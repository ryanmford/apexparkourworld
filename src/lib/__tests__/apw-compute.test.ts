import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeAPWState,
  extractCoachNamesFromCsv,
  extractCoordinatesFromMapsUrl,
  parseCoordinates,
  parseSafeDate,
  splitSetterNames,
  validateMinimumFeedIntegrity,
  type RawAPWPayloads,
} from "../apw-compute";
import {
  CONFIG,
  buildAthleteLocations,
  buildInstagramUrl,
  buildSetterLocations,
  buildSisterAppUrl,
  compareCoachesByCredentials,
  createSlug,
  doesRunMatchSpot,
  extractGoogleDriveFileId,
  extractInstagramShortcode,
  extractYouTubeId,
  formatCoachCredentials,
  formatMediaTimestamp,
  getAllRounderFloor,
  getAthleteDefaultSection,
  getAthleteTotalClips,
  getCoachCertSummary,
  getCollidingSpotNameKeys,
  getEarnedCoachCertCount,
  getEarnedPlayerLevels,
  getEventMilestoneLevel,
  getExplorerScore,
  getGlobalTotalClips,
  getLevelConfig,
  getNextLevelTarget,
  hydrateSnapshot,
  isSafeHttpUrl,
  normalizeForSearch,
  normalizeInstagramHandle,
  parseMediaTimestampSeconds,
  resolveCountryFlag,
  resolveCountryFromFlag,
  resolveVideoEmbed,
  resolveVideoThumbnailUrl,
  serializeDirectorySnapshot,
  serializeSnapshot,
} from "../apw-utils";
import {
  buildAthleteJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  describeAthlete,
  escapeHtml,
  getStaticRouteTitle,
  injectMetaTags,
  resolveSpotLookup,
  safeDecodeRouteSegment,
} from "../apw-meta";
import {
  buildAthleteOgSvg,
  buildGlobalOgSvg,
  buildSpotOgSvg,
  HAS_SPACE_GROTESK,
  renderSvgToPng,
} from "../apw-og";
import {
  computeScopedSetterStatsMap,
  getSortMetric,
} from "../../components/list/leaderboard/LeaderboardShared";
import { useDataStore } from "../../store/useDataStore";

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

describe("apw-utils level-up progression & helpers", () => {
  it("maps every level-up tier boundary accurately from 0 through 100+", () => {
    const cases: Array<[number, string]> = [
      [0, "Zero"],
      [1, "White"],
      [9, "White"],
      [10, "Yellow"],
      [19, "Yellow"],
      [20, "Orange"],
      [29, "Orange"],
      [30, "Red"],
      [40, "Green"],
      [50, "Blue"],
      [60, "Purple"],
      [70, "Brown"],
      [80, "Black"],
      [90, "Onyx"],
      [99, "Onyx"],
      [100, "Ether"],
      [142, "Ether"],
    ];

    for (const [level, expectedLabel] of cases) {
      expect(getLevelConfig(level).label).toBe(expectedLabel);
    }
  });

  it("computes next level-up target thresholds and progress percentages", () => {
    const zero = getNextLevelTarget(0);
    expect(zero.isMax).toBe(false);
    expect(zero.nextThreshold).toBe(1);
    expect(zero.remaining).toBe(1);
    expect(zero.progressPct).toBe(0);

    const whiteOne = getNextLevelTarget(1);
    expect(whiteOne.currentTier.label).toBe("White");
    expect(whiteOne.nextTier.label).toBe("Yellow");
    expect(whiteOne.nextThreshold).toBe(10);
    expect(whiteOne.remaining).toBe(9);
    expect(whiteOne.progressPct).toBe(10);

    const whiteNine = getNextLevelTarget(9);
    expect(whiteNine.progressPct).toBe(90);

    const midBlue = getNextLevelTarget(55);
    expect(midBlue.currentTier.label).toBe("Blue");
    expect(midBlue.nextTier.label).toBe("Purple");
    expect(midBlue.nextThreshold).toBe(60);
    expect(midBlue.remaining).toBe(5);
    expect(midBlue.progressPct).toBe(50);

    const ether = getNextLevelTarget(105);
    expect(ether.isMax).toBe(true);
    expect(ether.remaining).toBe(0);
    expect(ether.progressPct).toBe(100);
  });

  it("normalizes diacritics for slugs and search keys", () => {
    expect(createSlug("José María-López")).toBe("jose-maria-lopez");
    expect(normalizeForSearch("  Élodie  ")).toBe("elodie");
  });

  it("validates only http/https URLs and parses YouTube IDs", () => {
    expect(isSafeHttpUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(true);
    expect(isSafeHttpUrl("http://example.com/clip")).toBe(true);
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<script>")).toBe(false);
    expect(isSafeHttpUrl("Add link here")).toBe(false);

    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ?t=12")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://instagram.com/reel/abc")).toBeNull();
  });

  it("resolves inline embeds for YouTube Shorts/watch, Instagram posts/reels, Google Drive files/folders, Vimeo, TikTok, and direct video", () => {
    const ytShort = resolveVideoEmbed("https://www.youtube.com/shorts/iQWaWxTvKGM");
    expect(ytShort?.provider).toBe("youtube");
    expect(ytShort?.layout).toBe("portrait");
    expect(ytShort?.src).toContain("youtube-nocookie.com/embed/iQWaWxTvKGM");

    const ytWatch = resolveVideoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(ytWatch?.layout).toBe("landscape");
    expect(ytWatch?.src).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");

    const igPost = resolveVideoEmbed("https://www.instagram.com/p/CZztureJ672/?img_index=1");
    expect(igPost).toEqual({
      kind: "iframe",
      src: "https://www.instagram.com/p/CZztureJ672/embed/",
      provider: "instagram",
      layout: "card",
    });

    const igReels = resolveVideoEmbed("https://www.instagram.com/reels/C-p9JPNRRkP/");
    expect(igReels?.src).toBe("https://www.instagram.com/reel/C-p9JPNRRkP/embed/");

    const gdFile = resolveVideoEmbed("https://drive.google.com/file/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/view?usp=drive_link");
    expect(gdFile?.src).toBe("https://drive.google.com/file/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/preview");

    const gdFolder = resolveVideoEmbed("https://drive.google.com/drive/folders/1OtmDMyqMMDf5BQqzGpIuy8HZCoaIWVZT?usp=sharing");
    expect(gdFolder?.src).toBe("https://drive.google.com/embeddedfolderview?id=1OtmDMyqMMDf5BQqzGpIuy8HZCoaIWVZT#grid");

    const directMp4 = resolveVideoEmbed("https://cdn.example.com/run.mp4");
    expect(directMp4?.kind).toBe("video");

    expect(resolveVideoEmbed("https://www.skool.com/apexmovement/training-log-2?p=805b281a")).toBeNull();
  });

  it("preserves YouTube and Vimeo start/end timestamps across ?t=, ?start=, ?time_continue=, #t=, HMS, and colon formats", () => {
    expect(parseMediaTimestampSeconds("121")).toBe(121);
    expect(parseMediaTimestampSeconds("73s")).toBe(73);
    expect(parseMediaTimestampSeconds("2m1s")).toBe(121);
    expect(parseMediaTimestampSeconds("1h2m3s")).toBe(3723);
    expect(parseMediaTimestampSeconds("1:47")).toBe(107);
    expect(parseMediaTimestampSeconds("1:02:05")).toBe(3725);
    expect(parseMediaTimestampSeconds("0")).toBeNull();
    expect(parseMediaTimestampSeconds("invalid")).toBeNull();

    expect(formatMediaTimestamp(73)).toBe("1:13");
    expect(formatMediaTimestamp(107)).toBe("1:47");
    expect(formatMediaTimestamp(121)).toBe("2:01");
    expect(formatMediaTimestamp(3725)).toBe("1:02:05");

    const boulder28 = resolveVideoEmbed("https://youtu.be/5jzrloWmMWg?t=121");
    expect(boulder28).toEqual({
      kind: "iframe",
      src: "https://www.youtube-nocookie.com/embed/5jzrloWmMWg?autoplay=1&rel=0&playsinline=1&start=121",
      provider: "youtube",
      layout: "landscape",
      startSeconds: 121,
    });

    const boulder27 = resolveVideoEmbed("https://youtu.be/XeAgNQ2dV4g?t=73");
    expect(boulder27?.src).toContain("embed/XeAgNQ2dV4g?");
    expect(boulder27?.src).toContain("start=73");
    expect(boulder27?.startSeconds).toBe(73);

    const boulder26 = resolveVideoEmbed("https://youtu.be/XeAgNQ2dV4g?t=107");
    expect(boulder26?.src).toContain("start=107");
    expect(boulder26?.startSeconds).toBe(107);

    const hmsRange = resolveVideoEmbed(
      "https://www.youtube.com/watch?v=XeAgNQ2dV4g&t=1m13s&end=1m30s",
    );
    expect(hmsRange?.src).toContain("start=73&end=90");
    expect(hmsRange?.startSeconds).toBe(73);
    expect(hmsRange?.endSeconds).toBe(90);

    const hashTime = resolveVideoEmbed("https://www.youtube.com/watch?v=5jzrloWmMWg#t=2m1s");
    expect(hashTime?.src).toContain("start=121");
    expect(hashTime?.startSeconds).toBe(121);

    const timeContinue = resolveVideoEmbed(
      "https://m.youtube.com/watch?v=5jzrloWmMWg&time_continue=45",
    );
    expect(timeContinue?.src).toContain("start=45");

    const vimeoTs = resolveVideoEmbed("https://vimeo.com/123456789#t=1m20s");
    expect(vimeoTs).toEqual({
      kind: "iframe",
      src: "https://player.vimeo.com/video/123456789?autoplay=1#t=80s",
      provider: "vimeo",
      layout: "landscape",
      startSeconds: 80,
    });
  });

  it("rejects spoofed hostnames and unsafe URL schemes in extractYouTubeId and resolveVideoEmbed", () => {
    expect(extractYouTubeId("https://evil.com/shorts/12345678901")).toBeNull();
    expect(extractYouTubeId("https://notyoutube.com/watch?v=12345678901")).toBeNull();
    expect(extractYouTubeId("javascript:alert(1)")).toBeNull();

    expect(resolveVideoEmbed("https://evil.com/shorts/12345678901")).toBeNull();
    expect(resolveVideoEmbed("https://evilinstagram.com/reel/C-p9JPNRRkP/")).toBeNull();
    expect(resolveVideoEmbed("https://notvimeo.com/123456789")).toBeNull();
    expect(resolveVideoEmbed("https://fakedrive.google.com.evil.org/file/d/abc/view")).toBeNull();
    expect(resolveVideoEmbed("http://cdn.example.com/run.mp4")).toBeNull();
    expect(resolveVideoEmbed("javascript:alert(1)")).toBeNull();
  });

  it("classifies standalone coaching certifications into earned, in-progress, and optional tracks", () => {
    const summary = getCoachCertSummary({
      l1: 100,
      strength: 100,
      speed: 88,
      l2: 0,
      total: 288,
    });
    expect(summary?.earnedCount).toBe(2);
    expect(summary?.earned.map((t) => t.id)).toEqual(["l1", "strength"]);
    expect(summary?.inProgress.map((t) => t.id)).toEqual(["speed"]);
    expect(summary?.notStarted.map((t) => t.id)).toEqual(["l2"]);

    expect(formatCoachCredentials({ l1: 100, strength: 100, speed: 88, l2: 0, total: 288 })).toBe(
      "Certified: LVL 1, Strength",
    );
    expect(
      formatCoachCredentials(
        { l1: 100, strength: 100, speed: 88, l2: 0, total: 288 },
        { compact: true, includeInProgress: true },
      ),
    ).toBe("Certified: LVL 1, Strength · Speed 88%");
    expect(formatCoachCredentials({ l1: 65, strength: 0, speed: 0, l2: 0, total: 65 })).toBe(
      "Coaching: LVL 1 65%",
    );
    expect(formatCoachCredentials({ l1: 0, strength: 0, speed: 0, l2: 0, total: 0 })).toBe(
      "Coach on record",
    );

    // 1 finished cert (100 pts) outranks 4 unfinished certs (200 pts)
    const finishedOne = { l1: 100, strength: 0, speed: 0, l2: 0, total: 100 };
    const dabbledFour = { l1: 50, strength: 50, speed: 50, l2: 50, total: 200 };
    expect(getEarnedCoachCertCount(finishedOne)).toBe(1);
    expect(getEarnedCoachCertCount(dabbledFour)).toBe(0);
    expect(compareCoachesByCredentials(finishedOne, dabbledFour)).toBeLessThan(0);
  });

  it("returns 0, 1, 2, or 3 earned player level-up tiers in Speed -> Skill -> Free order", () => {
    expect(getEarnedPlayerLevels({ speedLevel: 0, skillLevel: 0, freeLevel: 0 })).toEqual([]);

    const one = getEarnedPlayerLevels({ speedLevel: 25, skillLevel: 0, freeLevel: 0 });
    expect(one.map((b) => [b.trackLabel, b.config.emoji])).toEqual([["Speed", "🟠"]]);

    const two = getEarnedPlayerLevels({ speedLevel: 25, skillLevel: 55, freeLevel: 0 });
    expect(two.map((b) => [b.trackLabel, b.config.emoji])).toEqual([
      ["Speed", "🟠"],
      ["Skill", "🔵"],
    ]);

    const three = getEarnedPlayerLevels({ speedLevel: 25, skillLevel: 55, freeLevel: 12 });
    expect(three.map((b) => [b.trackLabel, b.config.emoji])).toEqual([
      ["Speed", "🟠"],
      ["Skill", "🔵"],
      ["Free", "🟡"],
    ]);

    expect(getAllRounderFloor({ speedLevel: 82, skillLevel: 0, freeLevel: 0 })).toBe(0);
    expect(getAllRounderFloor({ speedLevel: 82, skillLevel: 28, freeLevel: 0 })).toBe(28);
    expect(getAllRounderFloor({ speedLevel: 0, skillLevel: 18, freeLevel: 9 })).toBe(9);
    expect(getAllRounderFloor({ speedLevel: 145, skillLevel: 16, freeLevel: 12 })).toBe(16);
    expect(getAllRounderFloor({ speedLevel: 41, skillLevel: 7, freeLevel: 4 })).toBe(7);

    expect(getExplorerScore({ uniqueCities: 0, uniqueCountries: 0 })).toBe(0);
    expect(getExplorerScore({ uniqueCities: 12, uniqueCountries: 1 })).toBe(13);
    expect(getExplorerScore({ uniqueCities: 4, uniqueCountries: 3 })).toBe(7);
  });

  it("normalizes Instagram handles and parses IG + Home town / Hometown from rankings sheets", () => {
    expect(normalizeInstagramHandle("tlynncarpenter")).toBe("tlynncarpenter");
    expect(normalizeInstagramHandle(" @joeyjpk ")).toBe("joeyjpk");
    expect(normalizeInstagramHandle("https://www.instagram.com/ella.bu.do/?hl=en")).toBe("ella.bu.do");
    expect(normalizeInstagramHandle("instagram.com/p/ABC123/")).toBeUndefined();
    expect(normalizeInstagramHandle("N/A")).toBeUndefined();
    expect(normalizeInstagramHandle("bad handle!")).toBeUndefined();
    expect(buildInstagramUrl("@tlynncarpenter")).toBe("https://www.instagram.com/tlynncarpenter/");

    const state = computeAPWState({
      speedCoursesCsv: "Course,City,Country,Flag\nCourse A,Denver,USA,🇺🇸",
      speedRankingsMCsv: "Rank,Country,Flag,Name,IG,Home town\n1,USA,🇺🇸,Joey Jepsen,joeyjpk,\"Broomfield, Colorado, USA\"",
      speedRankingsFCsv: "Rank,Country,Flag,Name,IG,Home town\n1,USA,🇺🇸,Taylor Carpenter,@tlynncarpenter,\"Kāneʻohe, Hawai'i, USA\"",
      speedLiveFeedCsv:
        "Course,Player,Time,Division,Date,Flag,Video proof\nCourse A,Joey Jepsen,12.3,M,2026-01-10,🇺🇸,https://youtu.be/abcdefghijk\nCourse A,Taylor Carpenter,13.1,F,2026-01-11,🇺🇸,https://youtu.be/abcdefghijk",
      skillCoursesCsv: "Challenge,City,Country,Flag\nSkill A,Mexico City,Mexico,🇲🇽",
      skillRankingsMCsv: "",
      skillRankingsFCsv: "Rank,Country,Flag,Name,IG,Hometown\n1,Mexico,🇲🇽,Ella Bucio,https://instagram.com/ella.bu.do/,\"México City, México\"",
      skillLiveFeedCsv:
        "Challenge,Player,✅ / ❌,Division,Date,Flag,Video proof\nSkill A,Ella Bucio,✅,F,2026-02-01,🇲🇽,https://youtu.be/abcdefghijk",
      coachesCsv: "",
      memberTabs: [],
    });

    const joey = state.players.find((p) => p.name === "Joey Jepsen");
    const taylor = state.players.find((p) => p.name === "Taylor Carpenter");
    const ella = state.players.find((p) => p.name === "Ella Bucio");

    expect(joey?.instagram).toBe("joeyjpk");
    expect(joey?.hometown).toBe("Broomfield, Colorado, USA");
    expect(taylor?.instagram).toBe("tlynncarpenter");
    expect(taylor?.hometown).toBe("Kāneʻohe, Hawai'i, USA");
    expect(ella?.instagram).toBe("ella.bu.do");
    expect(ella?.hometown).toBe("México City, México");
  });

  it("extracts milestone levels from explicit metadata or event titles", () => {
    expect(
      getEventMilestoneLevel({ type: "milestone", milestoneLevel: 60, title: "Reached Level 60 SKILL" }),
    ).toBe(60);
    expect(
      getEventMilestoneLevel({ type: "milestone", title: "Reached Level 40 SPEED" }),
    ).toBe(40);
    expect(
      getEventMilestoneLevel({ type: "milestone", title: "Reached LVL 70 SPEED" }),
    ).toBe(70);
    expect(getEventMilestoneLevel({ type: "run", title: "Level 50 Course" })).toBeNull();
  });

  it("resolves country flags with diacritic normalization and ranks logged locations by run volume", () => {
    expect(resolveCountryFlag("México")).toBe("🇲🇽");
    expect(resolveCountryFlag("El Salvador")).toBe("🇸🇻");
    expect(resolveCountryFlag("Guatemala")).toBe("🇬🇹");
    expect(resolveCountryFlag("Norway")).toBe("🇳🇴");
    expect(resolveCountryFlag("Portugal")).toBe("🇵🇹");
    expect(resolveCountryFlag("England")).toBe("🏴󠁧󠁢󠁥󠁮󠁧󠁿");
    expect(resolveCountryFlag("USA", "🇺🇸 extra")).toBe("🇺🇸");

    const summary = buildAthleteLocations([
      { id: "1", track: "speed", date: "2024-03-10", course: "C1", location: "Denver, CO, USA", city: "Denver", country: "USA" },
      { id: "2", track: "skill", date: "2025-07-04", course: "C2", location: "Denver, CO, USA", city: "Denver", country: "USA", videoUrl: "https://youtu.be/abcdefghijk" },
      { id: "3", track: "speed", date: "2025-01-12", course: "C3", location: "Boulder, CO, USA", city: "Boulder", country: "USA" },
      { id: "4", track: "free", date: "2026-02-15", course: "C4", location: "Oaxaca, México", city: "Oaxaca", country: "México" },
      { id: "5", track: "speed", date: "2026-02-16", course: "C5", location: "Almada, Portugal", city: "Almada", country: "Portugal" },
    ]);

    expect(summary.isFallback).toBe(false);
    expect(summary.totalCountries).toBe(3);
    expect(summary.totalCities).toBe(4);
    expect(summary.countries[0].country).toBe("USA");
    expect(summary.countries[0].flag).toBe("🇺🇸");
    expect(summary.countries[0].runCount).toBe(3);
    expect(summary.countries[0].firstDate).toBe("2024-03-10");
    expect(summary.countries[0].lastDate).toBe("2025-07-04");
    expect(summary.countries[0].cities.map((c) => [c.city, c.runCount])).toEqual([
      ["Denver", 2],
      ["Boulder", 1],
    ]);
    expect(summary.countries[0].cities[0].proofCount).toBe(1);
    const mexico = summary.countries.find((c) => c.country === "México");
    expect(mexico?.flag).toBe("🇲🇽");
    expect(mexico?.cities[0].tracks.free).toBe(1);

    const fallback = buildAthleteLocations([], ["Norway", "Portugal"], ["Oslo", "Almada"]);
    expect(fallback.isFallback).toBe(true);
    expect(fallback.countries.map((c) => [c.country, c.flag])).toEqual([
      ["Norway", "🇳🇴"],
      ["Portugal", "🇵🇹"],
    ]);
    expect(fallback.allCities.map((c) => c.city)).toEqual(["Oslo", "Almada"]);
  });
});

describe("apw-compute CSV aggregation & scoring rules", () => {
  it("filters failed/incomplete runs, ignores INTERIM TOP TIME, and merges Speed + Skill case-insensitively", () => {
    const speedCoursesCsv = [
      "Course,City,State/Province,Country,Flag,Points",
      "Boulder Rail,Boulder,CO,USA,🇺🇸,10",
      "London Vault,London,,UK,🇬🇧,12",
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,🏴,Video",
      "Boulder Rail,Jane Doe,12.40,F,2025-01-10,🇺🇸,https://youtu.be/abcdefghijk",
      "London Vault,jane doe,14.10,F,2025-02-05,🇺🇸,",
      "Boulder Rail,INTERIM TOP TIME,9.99,M,2025-01-01,🇺🇸,",
      "Boulder Rail,Incomplete Runner,?,M,2025-01-02,🇺🇸,",
    ].join("\n");

    const skillCoursesCsv = [
      "Challenge,City,Country,Flag",
      "Precision Gap,Paris,France,🇫🇷",
    ].join("\n");

    const skillLiveFeedCsv = [
      "Challenge,Player,✅ / ❌,Division,Date,Video",
      "Precision Gap,Jane Doe,✅,F,2025-03-01,https://youtu.be/12345678901",
      "Precision Gap,Jane Doe,❌,F,2025-03-02,https://youtu.be/12345678901",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({
        speedCoursesCsv,
        speedLiveFeedCsv,
        skillCoursesCsv,
        skillLiveFeedCsv,
      }),
    );

    expect(state.players).toHaveLength(1);
    const jane = state.players[0];
    expect(jane.name).toBe("Jane Doe");
    expect(jane.slug).toBe("jane-doe");
    expect(jane.gender).toBe("women");
    expect(jane.speedRuns).toBe(2);
    expect(jane.skillRuns).toBe(1);
    expect(jane.totalRuns).toBe(3);
    expect(jane.uniqueCountries).toBe(3);
    expect(jane.uniqueCities).toBe(3);
    expect(state.kpiStats.totalRuns).toBe(3);
    expect(state.kpiStats.totalCountries).toBe(3);
    expect(state.kpiStats.totalVideoProofs).toBe(2);
  });

  it("parses coaching certification percentages and ranks completed certifications ahead of unfinished progress", () => {
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Alex Coach,100%,85%,90%,50%",
      "Clamp Test,140%,-10%,N/A,25.6%",
      "Dabbler Coach,50%,50%,50%,50%",
      "INTERIM TOP TIME,100%,100%,100%,100%",
    ].join("\n");

    expect(extractCoachNamesFromCsv(coachesCsv)).toEqual([
      "Alex Coach",
      "Clamp Test",
      "Dabbler Coach",
    ]);

    const state = computeAPWState(emptyPayloads({ coachesCsv }));
    expect(state.coaches).toHaveLength(3);
    expect(state.coaches.map((c) => c.name)).toEqual([
      "Alex Coach",
      "Clamp Test",
      "Dabbler Coach",
    ]);
    expect(state.coaches[0].coaching).toEqual({
      l1: 100,
      strength: 85,
      speed: 90,
      l2: 50,
      total: 325,
    });
    expect(state.coaches[1].coaching).toEqual({
      l1: 100,
      strength: 0,
      speed: 0,
      l2: 26,
      total: 126,
    });
    expect(describeAthlete(state.coaches[1])).toBe("Certified: LVL 1 · LVL 2 26%");
  });

  it("enforces Foundations 24/24 badge across numbered-prefix (N. ...) assignments, suffixed (N/26) rows, and legacy Training Assignment rows", () => {
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Taylor Verified,100%,100%,100%,100%",
      "Sam MissingLink,50%,0%,0%,0%",
      "Legacy Suffixed,100%,0%,0%,0%",
      "Legacy Training,100%,0%,0%,0%",
    ].join("\n");

    const currentAssignments = [
      "1. Apply quadrupedal movement",
      "2. Apply a gallop landing",
      "3. Apply a precision landing",
      "4. Apply a forward roll",
      "5. Apply a dismount",
      "6. Do an earth route",
      "7. Apply rail balance",
      "8. Apply a broad jump",
      "9. Run a lava course",
      "10. Apply a step vault",
      "11. Apply a kong (up or vault)",
      "12. Apply a vault combo",
      "13. Apply a top-out",
      "14. Apply a wall run",
      "15. Apply a pop vault",
      "16. Apply an underbar",
      "17. Apply a climb-down",
      "18. Apply a cat leap",
      "19. Apply a climb-up (running, jumping, or cat hang)",
      "20. Do a 10-second drill",
      "21. Play a 5-10 move game of add-on",
      "22. Do a parkour challenge",
      "23. Do a speed run",
      "24. Do a freestyle parkour line",
    ];

    const makeCurrentTab = (missingLinkIndex: number | null) => {
      const rows = [
        ",TAYLOR VERIFIED ,☑️ ,VIDEO PROOF? ,DATE ",
        ",Mobility test: ankle dorsiflexion (R),TRUE,https://youtu.be/ignore00001,2025-04-01",
      ];
      currentAssignments.forEach((title, idx) => {
        const i = idx + 1;
        const link =
          missingLinkIndex === i ? "add link here" : `https://youtu.be/video${String(i).padStart(6, "0")}`;
        rows.push(`,"${title}",TRUE,${link},2025-04-${String((i % 28) + 1).padStart(2, "0")}`);
      });
      rows.push(",Coaching assignment 1,TRUE,https://youtu.be/ignore00002,2025-04-28");
      return rows.join("\n");
    };

    const makeSuffixedTab = () => {
      const rows = ["ColA,Assignment,Done,Video Proof,Date"];
      for (let i = 1; i <= 26; i++) {
        rows.push(`,Apply drill ${i} (${i}/26),TRUE,https://youtu.be/suf${String(i).padStart(7, "0")},2025-04-${String((i % 28) + 1).padStart(2, "0")}`);
      }
      return rows.join("\n");
    };

    const makeLegacyTab = () => {
      const rows = ["ColA,Assignment,Done,Video Proof,Date"];
      for (let i = 1; i <= 24; i++) {
        rows.push(`,Training Assignment ${i},TRUE,https://youtu.be/legacy${String(i).padStart(5, "0")},2025-04-${String((i % 28) + 1).padStart(2, "0")}`);
      }
      return rows.join("\n");
    };

    const state = computeAPWState(
      emptyPayloads({
        coachesCsv,
        memberTabs: [
          { name: "Taylor Verified", csv: makeCurrentTab(null) },
          { name: "Sam MissingLink", csv: makeCurrentTab(14) },
          { name: "Legacy Suffixed", csv: makeSuffixedTab() },
          { name: "Legacy Training", csv: makeLegacyTab() },
        ],
      }),
    );

    const taylor = state.coaches.find((c) => c.name === "Taylor Verified")!;
    const sam = state.coaches.find((c) => c.name === "Sam MissingLink")!;
    const suffixed = state.coaches.find((c) => c.name === "Legacy Suffixed")!;
    const legacy = state.coaches.find((c) => c.name === "Legacy Training")!;

    expect(taylor.foundations?.earned).toBe(true);
    expect(taylor.foundations?.completedCount).toBe(24);
    expect(taylor.foundations?.totalCount).toBe(24);
    expect(taylor.foundations?.assignments[0].title).toBe("1. Apply quadrupedal movement");
    expect(taylor.foundations?.assignments[23].title).toBe("24. Do a freestyle parkour line");

    expect(sam.foundations?.earned).toBe(false);
    expect(sam.foundations?.completedCount).toBe(23);
    expect(sam.foundations?.assignments.find((a) => a.number === 14)?.checkedWithoutProof).toBe(true);
    expect(sam.foundations?.assignments.find((a) => a.number === 14)?.title).toBe("14. Apply a wall run");

    expect(suffixed.foundations?.earned).toBe(true);
    expect(suffixed.foundations?.completedCount).toBe(26);
    expect(suffixed.foundations?.totalCount).toBe(26);

    expect(legacy.foundations?.earned).toBe(true);
    expect(legacy.foundations?.completedCount).toBe(24);
    expect(state.kpiStats.totalFoundationsEarned).toBe(3);
  });

  it("generates Milestone Audits strictly on run #1 and every 10th run per track chronologically", () => {
    const speedRows = ["Course,Player,Time,Division,Date,Video"];
    for (let i = 1; i <= 21; i++) {
      const day = String(i).padStart(2, "0");
      speedRows.push(`Course ${i},Milestone Athlete,10.${day},M,2025-01-${day},https://youtu.be/vid${String(i).padStart(8, "0")}`);
    }

    const skillRows = ["Challenge,Player,✅ / ❌,Division,Date"];
    skillRows.push("Skill One,Milestone Athlete,✅,M,2025-02-01");

    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: speedRows.join("\n"),
        skillLiveFeedCsv: skillRows.join("\n"),
      }),
    );

    const athlete = state.players[0];
    const speAudits = athlete.audits.filter((a) => a.track === "SPE");
    const skiAudits = athlete.audits.filter((a) => a.track === "SKI");

    expect(speAudits.map((a) => a.level)).toEqual([1, 10, 20]);
    expect(speAudits[0].courses).toHaveLength(1);
    expect(speAudits[0].date).toBe("2025-01-01");
    expect(speAudits[1].courses).toHaveLength(10);
    expect(speAudits[1].date).toBe("2025-01-10");
    expect(speAudits[2].courses).toHaveLength(10);
    expect(speAudits[2].date).toBe("2025-01-20");

    expect(skiAudits.map((a) => a.level)).toEqual([1]);
    expect(skiAudits[0].courses).toHaveLength(1);
  });

  it("parses FREE LIVE FEED tab, extracts Video proof links, merges ALL-CAPS players, and generates FRE audits", () => {
    const speedCoursesCsv = "Course,City,State/Province,Country,Flag\nBoulder Rail,Boulder,CO,USA,🇺🇸";
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,🏴,Video",
      "Boulder Rail,Taylor Carpenter,11.2,F,2024-05-01,🇺🇸,https://youtu.be/speedvid001",
    ].join("\n");

    const freeRows = [
      ",,,,,,,,,,,,,,,,",
      "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country,Filmer,Camera,Shoes,Challenge ID,Player ID,Send ID,Country,🏴",
    ];
    for (let i = 1; i <= 10; i++) {
      const day = String(i).padStart(2, "0");
      freeRows.push(
        `2025-06-${day},TAYLOR CARPENTER,✅,F,,https://www.youtube.com/shorts/freevid0${day}a,Golden,Colorado,USA,,,,,,,,`,
      );
    }
    freeRows.push(
      `2025-06-11,TAYLOR CARPENTER,❌,F,,https://www.youtube.com/shorts/failedvid11,Golden,Colorado,USA,,,,,,,,`,
    );
    freeRows.push(
      `2025-06-12,NEW FREE PLAYER,✅,M,Summer Jam,https://www.youtube.com/shorts/newfree0012,Denver,Colorado,USA,,,,,,,,`,
    );

    const state = computeAPWState(
      emptyPayloads({
        speedCoursesCsv,
        speedLiveFeedCsv,
        freeLiveFeedCsv: freeRows.join("\n"),
      }),
    );

    const taylor = state.players.find((p) => p.slug === "taylor-carpenter")!;
    expect(taylor).toBeDefined();
    expect(taylor.name).toBe("Taylor Carpenter");
    expect(taylor.speedRuns).toBe(1);
    expect(taylor.freeRuns).toBe(10);
    expect(taylor.freeLevel).toBe(10);
    expect(taylor.totalRuns).toBe(11);
    expect(taylor.cities).toContain("Golden");

    const freAudits = taylor.audits.filter((a) => a.track === "FRE");
    expect(freAudits.map((a) => a.level)).toEqual([1, 10]);
    expect(freAudits[0].courses[0].videoUrl).toBe("https://www.youtube.com/shorts/freevid001a");
    expect(freAudits[0].courses[0].flag).toBe("🇺🇸");

    const freeOnly = state.players.find((p) => p.slug === "new-free-player")!;
    expect(freeOnly).toBeDefined();
    expect(freeOnly.name).toBe("New Free Player");
    expect(freeOnly.flag).toBe("🇺🇸");
    expect(freeOnly.runs[0].course).toBe("Summer Jam (Denver)");

    expect(state.kpiStats.totalFreeRuns).toBe(11);
    expect(state.kpiStats.totalRuns).toBe(12);
    expect(state.kpiStats.totalVideoProofs).toBe(12);
    // 1 Speed course ("Boulder Rail") + 1 explicit Free event ("Summer Jam (Denver)"); synthetic city fallback labels excluded
    expect(state.kpiStats.totalSpots).toBe(2);
  });

  it("parses slash and ISO dates in pure UTC without timezone day-drift", () => {
    const slash = parseSafeDate("1/5/2025");
    expect(slash.formatted).toBe("2025-01-05");
    expect(slash.ts).toBe(Date.UTC(2025, 0, 5));

    const shortYear = parseSafeDate("12/31/24");
    expect(shortYear.formatted).toBe("2024-12-31");
    expect(shortYear.ts).toBe(Date.UTC(2024, 11, 31));

    const iso = parseSafeDate("2025-07-04T18:30:00Z");
    expect(iso.formatted).toBe("2025-07-04");
    expect(iso.ts).toBe(Date.UTC(2025, 6, 4));

    expect(parseSafeDate("?")).toEqual({ formatted: "?", ts: 0 });
    expect(parseSafeDate("Add date here")).toEqual({ formatted: "?", ts: 0 });
    expect(parseSafeDate("2/30/2025")).toEqual({ formatted: "2/30/2025", ts: 0 });
  });

  it("sorts undated runs after dated runs so undated rows never hijack Run #1 in Milestone Audits", () => {
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Undated Course,Chrono Runner,12.00,M,?",
      "Actual First Course,Chrono Runner,11.50,M,2024-03-10",
      "Second Course,Chrono Runner,11.20,M,2024-04-15",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedLiveFeedCsv }));
    const runner = state.players[0];
    const firstAudit = runner.audits.find((a) => a.track === "SPE" && a.level === 1)!;

    expect(firstAudit.date).toBe("2024-03-10");
    expect(firstAudit.courses[0].name).toBe("Actual First Course");
  });

  it("deduplicates same-day athlete bursts in recentEvents and prioritizes milestones over single runs", () => {
    const speedRows = ["Course,Player,Time,Division,Date"];
    // 9 earlier runs + 10th run on 2025-05-10 (hits milestone 10) + 11th run same day
    for (let i = 1; i <= 9; i++) {
      speedRows.push(`Early ${i},Burst Athlete,10.0,M,2025-04-0${i}`);
    }
    speedRows.push("Milestone Course,Burst Athlete,10.0,M,2025-05-10");
    speedRows.push("Extra Same Day,Burst Athlete,10.0,M,2025-05-10");
    // Multi-run non-milestone burst on 2025-05-12
    speedRows.push("Morning Line,Burst Athlete,10.0,M,2025-05-12");
    speedRows.push("Afternoon Line,Burst Athlete,10.0,M,2025-05-12");
    speedRows.push("Evening Line,Burst Athlete,10.0,M,2025-05-12");

    const state = computeAPWState(emptyPayloads({ speedLiveFeedCsv: speedRows.join("\n") }));

    const may10Events = state.recentEvents.filter((e) => e.date === "2025-05-10");
    expect(may10Events).toHaveLength(1);
    expect(may10Events[0].type).toBe("milestone");
    expect(may10Events[0].milestoneLevel).toBe(10);

    const may12Events = state.recentEvents.filter((e) => e.date === "2025-05-12");
    expect(may12Events).toHaveLength(1);
    expect(may12Events[0].type).toBe("run");
    expect(may12Events[0].subtitle).toContain("(+2 more)");
  });

  it("round-trips deduplicated SerializedAPWSnapshot cleanly and computes totalSpots + coachesTrend", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Flag",
      "Spot A,Denver,USA,🇺🇸",
      "Spot B,Boulder,USA,🇺🇸",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Spot A,Dual Athlete,10.5,M,2025-01-10",
    ].join("\n");
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Dual Athlete,100%,50%,0%,0%",
      "Coach Only,100%,100%,100%,100%",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv, coachesCsv }),
    );
    expect(state.kpiStats.totalSpots).toBe(2);
    expect(state.kpiStats.coachesTrend).toEqual([
      { label: "LVL 1", value: 2 },
      { label: "Strength", value: 1 },
      { label: "Speed", value: 1 },
      { label: "LVL 2", value: 1 },
    ]);

    const wire = serializeSnapshot(state);
    expect(wire.version).toBe(3);
    expect("players" in wire).toBe(false);
    expect("coaches" in wire).toBe(false);

    const hydrated = hydrateSnapshot(wire);
    expect(hydrated.players.map((p) => p.slug)).toEqual(["dual-athlete"]);
    expect(hydrated.coaches.map((c) => c.slug)).toEqual(["coach-only", "dual-athlete"]);

    expect(getAthleteDefaultSection(hydrated.players[0])).toBe("players");
    expect(getAthleteDefaultSection(hydrated.coaches[0])).toBe("coaches");
  });

  it("round-trips lean v4 directory snapshots while stripping heavy runs/audits/assignments", () => {
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Video",
      "Boulder Rail,Directory Runner,10.5,M,2025-01-10,https://youtu.be/abcdefghijk",
      "Denver Gap,Directory Runner,11.0,M,2025-01-11,",
    ].join("\n");
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Directory Runner,100%,0%,0%,0%",
    ].join("\n");
    const memberTabRows = ["ColA,Assignment,Done,Video Proof,Date"];
    for (let i = 1; i <= 24; i++) {
      memberTabRows.push(
        `,${i}. Foundations drill ${i},TRUE,https://youtu.be/dirvid${String(i).padStart(5, "0")},2025-02-01`,
      );
    }

    const fullState = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv,
        coachesCsv,
        memberTabs: [{ name: "Directory Runner", csv: memberTabRows.join("\n") }],
      }),
    );

    const directoryWire = serializeDirectorySnapshot(fullState);
    expect(directoryWire.version).toBe(4);
    expect(directoryWire.isDirectory).toBe(true);
    expect(Array.isArray(directoryWire.courseIndex)).toBe(true);
    expect(directoryWire.courseIndex).toContain("boulder rail");
    expect(directoryWire.allAthletes[0].courseSearchKey).toBeUndefined();
    expect(directoryWire.allAthletes[0].courseIds?.length).toBe(2);

    const hydrated = hydrateSnapshot(directoryWire);
    const runner = hydrated.allAthletes.find((a) => a.slug === "directory-runner")!;
    expect(runner).toBeDefined();
    expect(runner.detailsLoaded).toBe(false);
    expect(runner.runs).toEqual([]);
    expect(runner.audits).toEqual([]);
    expect(runner.foundations?.earned).toBe(true);
    expect(runner.foundations?.completedCount).toBe(24);
    expect(runner.foundations?.assignments).toEqual([]);
    expect(runner.videoProofCount).toBe(25);
    expect(runner.courseSearchKey).toContain("boulder rail");
    expect(runner.courseSearchKey).toContain("denver gap");
  });

  it("matches courseLocations case-insensitively, infers fallback player flags, deduplicates exact rows, and tags repeat PRs", () => {
    const speedCoursesCsv = [
      "Course,City,State/Province,Country,Flag",
      "Boulder Rail,Boulder,CO,USA,🇺🇸",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Video",
      "boulder rail,Case Runner,12.50,M,2025-01-10,https://youtu.be/vid00000001",
      // Exact duplicate sheet row — should be skipped
      "boulder rail,Case Runner,12.50,M,2025-01-10,https://youtu.be/vid00000001",
      // Legitimate newer PR on same course — kept and tagged repeatIndex = 2
      "BOULDER RAIL,Case Runner,11.80,M,2025-02-15,https://youtu.be/vid00000002",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }),
    );
    const runner = state.players[0];
    expect(runner.speedRuns).toBe(2);
    expect(runner.flag).toBe("🇺🇸");
    expect(runner.cities).toEqual(["Boulder"]);
    expect(runner.runs[0].repeatIndex).toBeUndefined();
    expect(runner.runs[1].repeatIndex).toBe(2);
    expect(runner.audits[0].timestamp).toBe(Date.UTC(2025, 0, 10));
  });

  it("seeds undated runs into the sparkline baseline instead of creating a fake final-month spike and sorts players by totalRuns", () => {
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Old 1,Speed Only,10.0,M,?",
      "Old 2,Speed Only,10.1,M,?",
      "Old 3,Speed Only,10.2,M,?",
      "Jan Run,Speed Only,10.3,M,2025-01-10",
      "Feb Run,Speed Only,10.4,M,2025-02-10",
    ].join("\n");
    const skillLiveFeedCsv = [
      "Challenge,Player,✅ / ❌,Division,Date",
      "Sk 1,Skill Specialist,✅,F,2025-01-12",
      "Sk 2,Skill Specialist,✅,F,2025-01-13",
      "Sk 3,Skill Specialist,✅,F,2025-01-14",
      "Sk 4,Skill Specialist,✅,F,2025-01-15",
      "Sk 5,Skill Specialist,✅,F,2025-02-12",
      "Sk 6,Skill Specialist,✅,F,2025-02-13",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedLiveFeedCsv, skillLiveFeedCsv }),
    );

    // Skill Specialist (6 total runs) outranks Speed Only (5 total runs) under totalRuns default sort
    expect(state.players.map((p) => p.name)).toEqual(["Skill Specialist", "Speed Only"]);

    // 3 undated runs + 5 Jan runs = 8 in Jan; + 3 Feb runs = 11 total (no artificial Feb spike)
    expect(state.kpiStats.runsTrend).toEqual([
      { label: "2025-01", value: 8 },
      { label: "2025-02", value: 11 },
    ]);
  });

  it("preserves prior Foundations records when a coach member tab fails transiently", () => {
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Resilient Coach,100%,50%,0%,0%",
    ].join("\n");
    const rows = ["ColA,Assignment,Done,Video Proof,Date"];
    for (let i = 1; i <= 24; i++) {
      rows.push(`,${i}. Foundations drill ${i},TRUE,https://youtu.be/keep${String(i).padStart(7, "0")},2025-03-01`);
    }

    const initialState = computeAPWState(
      emptyPayloads({
        coachesCsv,
        memberTabs: [{ name: "Resilient Coach", csv: rows.join("\n") }],
      }),
    );
    const initialCoach = initialState.allAthletes.find((a) => a.slug === "resilient-coach")!;
    expect(initialCoach.foundations?.earned).toBe(true);

    const prevMap = new Map(initialState.allAthletes.map((a) => [a.slug, a]));
    const degradedState = computeAPWState(
      emptyPayloads({
        coachesCsv,
        memberTabs: [],
        failedMemberTabs: ["Resilient Coach"],
      }),
      prevMap,
    );

    const degradedCoach = degradedState.allAthletes.find((a) => a.slug === "resilient-coach")!;
    expect(degradedCoach.foundations?.earned).toBe(true);
    expect(degradedCoach.foundations?.completedCount).toBe(24);
    expect(degradedState.kpiStats.totalFoundationsEarned).toBe(1);
  });

  it("escapes HTML and injects OpenGraph meta tags via shared apw-meta helpers", () => {
    expect(escapeHtml(`<script>"&'</script>`)).toBe("&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");

    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: "Course,Player,Time,Division,Date\nSpot A,Meta Runner,10.0,M,2025-01-01",
      }),
    );
    const desc = describeAthlete(state.players[0]);
    expect(desc).toBe("Speed LVL 1 · Skill LVL 0 · 1 total clip");

    const baseHtml = `<!doctype html><html><head><title>Old</title><meta name="title" content="Old" /><meta name="description" content="Old" /><link rel="canonical" href="https://old.example" /><meta property="og:title" content="Old" /><meta property="og:description" content="Old" /><meta property="og:url" content="Old" /><meta property="og:image" content="Old" /><meta property="og:image:alt" content="Old" /><meta name="twitter:title" content="Old" /><meta name="twitter:description" content="Old" /><meta name="twitter:image" content="Old" /><meta name="twitter:image:alt" content="Old" /></head><body></body></html>`;
    const injected = injectMetaTags(baseHtml, {
      title: `Meta "Runner" | APEX PARKOUR WORLD`,
      description: desc,
      imageUrl: "https://apexparkourworld.com/api/og.png?slug=meta-runner",
      imageAlt: `Meta "Runner" card`,
      canonicalUrl: "https://apexparkourworld.com/players/meta-runner",
    });

    expect(injected).toContain("<title>Meta &quot;Runner&quot; | APEX PARKOUR WORLD</title>");
    expect(injected).toContain(`<link rel="canonical" href="https://apexparkourworld.com/players/meta-runner" />`);
    expect(injected).toContain(`property="og:image" content="https://apexparkourworld.com/api/og.png?slug=meta-runner"`);
    expect(injected).toContain(`property="og:image:alt" content="Meta &quot;Runner&quot; card"`);
  });

  it("deduplicates exact Free feed rows and excludes synthetic fallback labels from totalSpots", () => {
    const freeLiveFeedCsv = [
      "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country",
      "2025-07-01,Free Dup,✅,M,,https://youtu.be/freedup0001,Denver,CO,USA",
      "2025-07-01,Free Dup,✅,M,,https://youtu.be/freedup0001,Denver,CO,USA",
      "2025-07-02,Free Dup,✅,M,River Jam,https://youtu.be/freedup0002,Denver,CO,USA",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ freeLiveFeedCsv }));
    const athlete = state.players[0];
    expect(athlete.freeRuns).toBe(2);
    expect(state.kpiStats.totalSpots).toBe(1);
  });

  it("parses shifted Foundations tab headers and expanded curriculum denominators dynamically", () => {
    const coachesCsv = ["Name,L1,Strength,Speed,L2", "Dynamic Grad,100%,0%,0%,0%"].join("\n");
    const shiftedRows = ["Notes,Date,Video Proof,Done,Assignment"];
    for (let i = 1; i <= 28; i++) {
      shiftedRows.push(
        `row${i},2025-05-${String((i % 28) + 1).padStart(2, "0")},https://youtu.be/dynvid${String(i).padStart(5, "0")},TRUE,Curriculum drill (${i}/28)`,
      );
    }

    const state = computeAPWState(
      emptyPayloads({
        coachesCsv,
        memberTabs: [{ name: "Dynamic Grad", csv: shiftedRows.join("\n") }],
      }),
    );

    const grad = state.coaches[0];
    expect(grad.foundations?.earned).toBe(true);
    expect(grad.foundations?.completedCount).toBe(28);
    expect(grad.foundations?.totalCount).toBe(28);
    expect(describeAthlete(grad)).toContain("Foundations 28/28");
  });

  it("infers country from flag emojis for coach-only profiles and maps sister-app theme URLs", () => {
    expect(resolveCountryFromFlag("🇺🇸")).toBe("USA");
    expect(resolveCountryFromFlag("🇯🇵")).toBe("Japan");

    const coachesCsv = ["Name,Flag,L1,Strength,Speed,L2", "Flag Coach,🇯🇵,100%,0%,0%,0%"].join("\n");
    const state = computeAPWState(emptyPayloads({ coachesCsv }));
    expect(state.coaches[0].countries).toEqual(["Japan"]);
    expect(state.coaches[0].uniqueCountries).toBe(1);

    expect(
      buildSisterAppUrl("https://apexspeedrun.com", {
        path: "/players/jane-doe",
        theme: "light",
      }),
    ).toBe("https://apexspeedrun.com/players/jane-doe?theme=light");
  });

  it("prevents regex $-backreference corruption in injectMetaTags and injects Person JSON-LD", () => {
    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: "Course,Player,Time,Division,Date\nSpot A,Ca$h $& Runner,10.0,M,2025-01-01",
      }),
    );
    const athlete = state.players[0];
    const jsonLd = buildAthleteJsonLd(
      athlete,
      "https://apexparkourworld.com/players/ca-h-runner",
      "https://apexparkourworld.com/api/og.png?slug=ca-h-runner",
      "player",
    );
    expect(jsonLd["@type"]).toBe("Person");
    expect(jsonLd.name).toBe("Ca$h $& Runner");

    const baseHtml = `<!doctype html><html><head><title>Old</title><meta name="description" content="Old" /><script type="application/ld+json">{"@type":"WebApplication"}</script></head><body></body></html>`;
    const injected = injectMetaTags(baseHtml, {
      title: `Ca$h $& Runner | APEX PARKOUR WORLD`,
      description: `Earned $100 & $' progress`,
      imageUrl: "https://apexparkourworld.com/api/og.png?slug=ca-h-runner",
      imageAlt: `Ca$h $& Runner`,
      canonicalUrl: "https://apexparkourworld.com/players/ca-h-runner",
      jsonLd,
    });

    expect(injected).toContain("<title>Ca$h $&amp; Runner | APEX PARKOUR WORLD</title>");
    expect(injected).toContain(`content="Earned $100 &amp; $&#39; progress"`);
    expect(injected).toContain(`"@type":"Person"`);
    expect(injected).not.toContain(`"@type":"WebApplication"`);
  });

  it("uses composite coach cert+total metric in getSortMetric so competition ranks avoid false ties", () => {
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "High Progress,100%,80%,0%,0%",
      "Low Progress,100%,10%,0%,0%",
      "Zero Cert High,90%,90%,90%,90%",
    ].join("\n");
    const state = computeAPWState(emptyPayloads({ coachesCsv }));
    const [high, low, zero] = state.coaches;
    const mHigh = getSortMetric(high, "coaches", "total", "certs");
    const mLow = getSortMetric(low, "coaches", "total", "certs");
    const mZero = getSortMetric(zero, "coaches", "total", "certs");

    expect(mHigh).toBeGreaterThan(mLow);
    expect(mLow).toBeGreaterThan(mZero);
  });

  it("counts Speed runs, Skill challenges, Free lines, and Foundations proofs in totalClips", () => {
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Speed 1,Multi Clip,10.0,M,2025-01-10",
    ].join("\n");
    const skillLiveFeedCsv = [
      "Challenge,Player,✅ / ❌,Division,Date",
      "Skill 1,Multi Clip,✅,M,2025-01-11",
    ].join("\n");
    const freeLiveFeedCsv = [
      "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country",
      "2025-01-12,Multi Clip,✅,M,Jam 1,https://youtu.be/freeclip001,Boulder,CO,USA",
    ].join("\n");
    const coachesCsv = ["Name,L1,Strength,Speed,L2", "Multi Clip,100%,0%,0%,0%"].join("\n");
    const memberCsv = [
      "ColA,Assignment,Done,Video Proof,Date",
      ",Training Assignment 1,TRUE,https://youtu.be/fndclip0001,2025-01-13",
      ",Training Assignment 2,TRUE,https://youtu.be/fndclip0002,2025-02-04",
      ",Training Assignment 3,TRUE,,2025-02-05",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv,
        skillLiveFeedCsv,
        freeLiveFeedCsv,
        coachesCsv,
        memberTabs: [{ name: "Multi Clip", csv: memberCsv }],
      }),
    );

    const athlete = state.allAthletes.find((a) => a.slug === "multi-clip")!;
    expect(athlete.totalRuns).toBe(3);
    expect(athlete.foundations?.completedCount).toBe(2);
    expect(getAthleteTotalClips(athlete)).toBe(5);
    expect(state.kpiStats.totalFoundationsProofs).toBe(2);
    expect(state.kpiStats.totalClips).toBe(5);
    expect(getGlobalTotalClips(state.kpiStats)).toBe(5);
    expect(state.kpiStats.runsTrend).toEqual([
      { label: "2025-01", value: 4 },
      { label: "2025-02", value: 5 },
    ]);
    expect(describeAthlete(athlete)).toContain("5 total clips");
  });

  it("preserves explicit coach Country columns without inflating global run-location country counts", () => {
    const coachesCsv = [
      "Name,Country,L1,Strength,Speed,L2",
      "Nordic Coach,Norway,100%,0%,0%,0%",
      "Hybrid Coach,Portugal,100%,100%,0%,0%",
    ].join("\n");
    const speedCoursesCsv = [
      "Course,City,Country,Flag",
      "Boulder Rail,Boulder,USA,🇺🇸",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Boulder Rail,Hybrid Coach,12.10,M,2025-05-01",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ coachesCsv, speedCoursesCsv, speedLiveFeedCsv }),
    );

    const nordic = state.coaches.find((c) => c.slug === "nordic-coach")!;
    const hybrid = state.coaches.find((c) => c.slug === "hybrid-coach")!;

    expect(nordic.countries).toEqual(["Norway"]);
    expect(nordic.uniqueCountries).toBe(1);
    expect(hybrid.countries).toContain("Portugal");
    expect(hybrid.countries).toContain("USA");
    expect(hybrid.uniqueCountries).toBe(2);
    // Global KPI country count remains scoped to verified run locations (USA only)
    expect(state.kpiStats.totalCountries).toBe(1);
  });

  it("parses emoji 🏴 flag headers in Speed and Skill rankings sheets", () => {
    const speedRankingsMCsv = [
      "Player,🏴,Points",
      "Flagged Runner,🇸🇪,100",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Track 1,Flagged Runner,10.50,M,2025-03-01",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedRankingsMCsv, speedLiveFeedCsv }),
    );
    expect(state.players[0].flag).toBe("🇸🇪");
  });

  it("omits removed dead wire fields from computed athletes, runs, and audits", () => {
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Video",
      "Track 1,Lean Athlete,10.50,M,2025-03-01,https://youtu.be/abcdefghijk",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedLiveFeedCsv }));
    const athlete = state.players[0];

    expect("type" in athlete).toBe(false);
    expect("points" in athlete.runs[0]).toBe(false);
    expect("verifiedCount" in athlete.audits[0]).toBe(false);
  });

  it("returns synchronized static route titles and renders valid OG PNG cards with bundled Space Grotesk", () => {
    expect(getStaticRouteTitle("/")).toBe("APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/home")).toBe("APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/players")).toBe("Players Leaderboard | APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/coaches")).toBe("Coaches Leaderboard | APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/hof")).toBe("Hall of Fame | APEX PARKOUR WORLD");

    expect(HAS_SPACE_GROTESK).toBe(true);

    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: "Course,Player,Time,Division,Date\nSpot A,OG Runner,10.0,M,2025-01-01",
      }),
    );
    const png = renderSvgToPng(buildGlobalOgSvg(state, "home", "apexparkourworld.com"));
    expect(png.byteLength).toBeGreaterThan(1000);
    // PNG magic signature: 89 50 4E 47
    expect(Array.from(png.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("validates minimum feed integrity and rejects empty or degraded payloads", () => {
    const emptyState = computeAPWState(emptyPayloads());
    const badResult = validateMinimumFeedIntegrity(emptyPayloads(), emptyState);
    expect(badResult.ok).toBe(false);
    expect(badResult.reason).toBeTruthy();

    const healthyPayload = emptyPayloads({
      speedLiveFeedCsv: "Course,Player,Time,Division,Date\nSpot A,Runner 1,10.0,M,2025-01-01",
      skillLiveFeedCsv: "Course,Player,Status,Division,Date\nLine B,Runner 2,✅,F,2025-01-02",
      coachesCsv: "Name,L1,Strength,Speed,L2\nCoach 1,100%,0%,0%,0%",
    });
    const healthyState = computeAPWState(healthyPayload);
    const okResult = validateMinimumFeedIntegrity(healthyPayload, healthyState);
    expect(okResult.ok).toBe(true);
    expect(okResult.reason).toBeUndefined();
  });

  it("preserves coach homeCountry and precomputes coachSearchKey for credential queries", () => {
    const coachesCsv = [
      "Name,Country,L1,Strength,Speed,L2",
      "Elena Silva,Portugal,100%,100%,50%,0%",
    ].join("\n");
    const speedCoursesCsv = [
      "Course,City,Country,Flag",
      "Boulder Rail,Boulder,USA,🇺🇸",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Boulder Rail,Elena Silva,12.10,F,2025-05-01",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ coachesCsv, speedCoursesCsv, speedLiveFeedCsv }),
    );
    const coach = state.coaches.find((c) => c.slug === "elena-silva")!;
    expect(coach.homeCountry).toBe("Portugal");
    expect(coach.coachSearchKey).toContain("elena silva");
    expect(coach.coachSearchKey).toContain("portugal");
    expect(coach.coachSearchKey).toContain("l1");
    expect(coach.coachSearchKey).toContain("strength");
    expect(coach.coachSearchKey).toContain("certified");
  });

  it("normalizes course lookups across case/diacritics and prevents feed typos from inflating uniqueSpots", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Flag",
      "Café Wall,Paris,France,🇫🇷",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "cafe wall,Runner A,10.0,M,2025-01-01",
      "Typo Spot Not In Directory,Runner A,11.0,M,2025-01-02",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }),
    );
    const runner = state.players[0];
    expect(runner.runs[0].country).toBe("France");
    expect(runner.runs[0].city).toBe("Paris");
    // Only canonical course spot counted when canonical course sheet is present
    expect(state.kpiStats.totalSpots).toBe(1);
  });

  it("aggregates Setters across Speed & Skill courses with Option A ranking, lead/assist dedupe, and casing-safe player merge", () => {
    const speedCoursesCsv = [
      "Course,City,State/Province,Country,Flag,Coords,Date Set,Lead Setter,Assistant Setter,Rules",
      '"Boulder Rail",Boulder,CO,USA,🇺🇸,"40.0150, -105.2705",2025-02-10,"Leon van der zouwen, Bob Builder","Bob Builder & Cara Assist",https://youtu.be/rules000001',
      '"Denver Gap",Denver,CO,USA,🇺🇸,"39.7392, -104.9903",2025-03-01,"Cara Assist","",',
      '"No GPS Spot",Austin,TX,USA,🇺🇸,"not-coords",2025-03-05,"Cara Assist","",',
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Video",
      "Boulder Rail,Leon van der Zouwen,10.50,M,2025-02-15,https://youtu.be/run00000001",
    ].join("\n");

    const skillCoursesCsv = [
      "Challenge,City,Country,Flag,Coordinates,Date Set,Lead,Assistant,Points,Description,Rules Video",
      '"Paris Precision",Paris,France,🇫🇷,"48.8566, 2.3522",2025-04-01,"Leon van der Zouwen","",8,"Clean kong pre",https://youtu.be/skillrul001',
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({
        speedCoursesCsv,
        speedLiveFeedCsv,
        skillCoursesCsv,
      }),
    );

    // Leon merges case-insensitively with SPEED_LIVE and keeps live-feed display casing
    const leon = state.allAthletes.find((a) => a.slug === "leon-van-der-zouwen")!;
    expect(leon).toBeDefined();
    expect(leon.name).toBe("Leon van der Zouwen");
    expect(leon.totalRuns).toBe(1);
    expect(leon.setterStats?.totalSets).toBe(2);
    expect(leon.setterStats?.leadSets).toBe(2);
    expect(leon.setterStats?.assistSets).toBe(0);
    expect(leon.setterStats?.speedSets).toBe(1);
    expect(leon.setterStats?.skillSets).toBe(1);
    expect(getAthleteDefaultSection(leon)).toBe("players");

    // Bob was listed as both Lead and Assistant on Boulder Rail — deduped to 1 Lead set
    const bob = state.allAthletes.find((a) => a.slug === "bob-builder")!;
    expect(bob.setterStats?.totalSets).toBe(1);
    expect(bob.setterStats?.leadSets).toBe(1);
    expect(bob.setterStats?.assistSets).toBe(0);
    expect(getAthleteDefaultSection(bob)).toBe("setters");

    // Cara has 2 Lead + 1 Assist = 3 total sets -> ranked #1 under Option A
    const cara = state.allAthletes.find((a) => a.slug === "cara-assist")!;
    expect(cara.setterStats?.totalSets).toBe(3);
    expect(cara.setterStats?.leadSets).toBe(2);
    expect(cara.setterStats?.assistSets).toBe(1);
    expect(state.setters.map((s) => s.slug)).toEqual([
      "cara-assist",
      "leon-van-der-zouwen",
      "bob-builder",
    ]);
    expect(state.kpiStats.totalSetters).toBe(3);

    // Only courses with valid lat/lng appear in spots[] (3 valid, 1 invalid excluded)
    expect(state.spots).toHaveLength(3);
    const boulderSpot = state.spots.find((s) => s.name === "Boulder Rail")!;
    expect(boulderSpot.lat).toBeCloseTo(40.015, 3);
    expect(boulderSpot.lng).toBeCloseTo(-105.2705, 3);
    expect(boulderSpot.leadSlugs).toEqual(["leon-van-der-zouwen", "bob-builder"]);
    expect(boulderSpot.assistSlugs).toEqual(["cara-assist"]);
    expect(boulderSpot.rulesUrl).toBe("https://youtu.be/rules000001");

    // Directory snapshot v4 preserves spots, setters, and links spot.courseId to athlete.courseIds
    const wire = serializeDirectorySnapshot(state);
    expect(wire.spots).toHaveLength(3);
    const hydrated = hydrateSnapshot(wire);
    expect(hydrated.setters.map((s) => s.slug)).toEqual([
      "cara-assist",
      "leon-van-der-zouwen",
      "bob-builder",
    ]);
    expect(hydrated.spots).toHaveLength(3);
    const hydratedLeon = hydrated.allAthletes.find((a) => a.slug === "leon-van-der-zouwen")!;
    const hydratedBoulder = hydrated.spots.find((s) => s.name === "Boulder Rail")!;
    expect(typeof hydratedBoulder.courseId).toBe("number");
    expect(hydratedLeon.courseIds).toContain(hydratedBoulder.courseId);

    // Static route titles and OG cards cover /map and /setters
    expect(getStaticRouteTitle("/map")).toBe("Global Spot Map | APEX PARKOUR WORLD");
    expect(getStaticRouteTitle("/setters")).toBe("Setters Leaderboard | APEX PARKOUR WORLD");
    const mapOg = renderSvgToPng(buildGlobalOgSvg(state, "map", "apexparkourworld.com"));
    expect(mapOg.byteLength).toBeGreaterThan(1000);
  });

  it("populates setterStats geography independently, separates cross-track courseIds, and handles delimiters/placeholders/dedupe/rich metadata", () => {
    const speedCoursesCsv = [
      "Course,City,State/Province,Country,Flag,Coords,Date Set,Lead Setter,Assistant Setter,Google Maps,Length (m),Type",
      '"Twin Name",Boulder,CO,USA,🇺🇸,"40.0150, -105.2705",2025-02-10,"Alice Setter and Bob + TBD","N/A; Cara / unknown | -","https://maps.google.com/?q=40.015,-105.2705",48.5,Outdoor',
      // Exact duplicate (track, course) row should be deduplicated
      '"Twin Name",Boulder,CO,USA,🇺🇸,"40.0150, -105.2705",2025-02-10,"Alice Setter","","https://maps.google.com/?q=40.015,-105.2705",48.5,Outdoor',
    ].join("\n");

    const skillCoursesCsv = [
      "Challenge,City,Country,Flag,Coordinates,Date Set,Lead,Assistant,Google Maps,Type,Points",
      '"Twin Name",Tokyo,Japan,🇯🇵,"35.6762, 139.6503",2025-03-15,"Alice Setter","",javascript:alert(1),Precision,9',
    ].join("\n");

    // Alice ran ONLY in London (UK) — her setter geography (USA, Japan) must stay tracked on setterStats
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Twin Name,Alice Setter,10.20,F,2025-02-20",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({ speedCoursesCsv, skillCoursesCsv, speedLiveFeedCsv }),
    );

    // Placeholders (TBD, N/A, unknown, -) must be excluded from setters
    expect(state.setters.map((s) => s.slug).sort()).toEqual([
      "alice-setter",
      "bob",
      "cara",
    ]);

    const alice = state.allAthletes.find((a) => a.slug === "alice-setter")!;
    expect(alice.setterStats?.totalSets).toBe(2); // duplicate speed row did not double-count
    expect(alice.setterStats?.countries).toEqual(["Japan", "USA"]);
    expect(alice.setterStats?.cities).toEqual(["Boulder", "Tokyo"]);
    expect(alice.setterSearchKey).toContain("japan");
    expect(alice.setterSearchKey).toContain("tokyo");

    // Cross-track same course name produces two distinct spots with distinct courseIds
    expect(state.spots).toHaveLength(2);
    const speedSpot = state.spots.find((s) => s.track === "speed")!;
    const skillSpot = state.spots.find((s) => s.track === "skill")!;
    expect(speedSpot.courseId).not.toBe(skillSpot.courseId);
    expect(speedSpot.googleMapsUrl).toBe("https://maps.google.com/?q=40.015,-105.2705");
    expect(speedSpot.lengthMeters).toBe(49);
    expect(speedSpot.courseType).toBe("Outdoor");
    // Unsafe javascript: Google Maps URL is rejected
    expect(skillSpot.googleMapsUrl).toBeUndefined();
    expect(skillSpot.courseType).toBe("Precision");

    // Round-trip through directory snapshot preserves cross-track courseId separation (Alice cleared Speed only, not Skill)
    const dirWire = serializeDirectorySnapshot(state);
    const hydrated = hydrateSnapshot(dirWire);
    const hAlice = hydrated.allAthletes.find((a) => a.slug === "alice-setter")!;
    const hSpeedSpot = hydrated.spots.find((s) => s.track === "speed")!;
    const hSkillSpot = hydrated.spots.find((s) => s.track === "skill")!;
    expect(hSpeedSpot.courseId).not.toBe(hSkillSpot.courseId);
    expect(hAlice.courseIds).toContain(hSpeedSpot.courseId);
    expect(hAlice.courseIds).not.toContain(hSkillSpot.courseId);
    expect(hAlice.setterStats?.countries).toEqual(["Japan", "USA"]);
    expect(hAlice.setterStats?.cities).toEqual(["Boulder", "Tokyo"]);
  });

  it("rejects wiped spots/setters in validateMinimumFeedIntegrity when course headers declare them and renders Spot/Setter OG cards safely", () => {
    const brokenCoursePayload = emptyPayloads({
      speedCoursesCsv: "Course,City,Country,Coords,Lead Setter\nBroken Row,Denver,USA,bad-coords,",
      speedLiveFeedCsv: "Course,Player,Time,Division,Date\nSpot A,Runner 1,10.0,M,2025-01-01",
      skillLiveFeedCsv: "Challenge,Player,✅ / ❌,Division,Date\nLine B,Runner 2,✅,F,2025-01-02",
      coachesCsv: "Name,L1,Strength,Speed,L2\nCoach 1,100%,0%,0%,0%",
    });
    const brokenState = computeAPWState(brokenCoursePayload);
    const integrity = validateMinimumFeedIntegrity(brokenCoursePayload, brokenState);
    expect(integrity.ok).toBe(false);
    expect(integrity.reason).toMatch(/mappable GPS spots|setters/i);

    // Non-setter requested with type="setter" falls back cleanly to PLAYER PASSPORT card
    const nonSetter = brokenState.players[0];
    const fallbackSvg = buildAthleteOgSvg(nonSetter, "setter", "apexparkourworld.com");
    expect(fallbackSvg).toContain("PLAYER PASSPORT");
    expect(fallbackSvg).not.toContain("COURSE SETTER");

    // Spot OG card renders valid PNG with spot metadata
    const spotSvg = buildSpotOgSvg(
      {
        id: "speed-boulder-rail",
        slug: "boulder-rail",
        track: "speed",
        name: "Boulder Rail",
        city: "Boulder",
        state: "CO",
        country: "USA",
        flag: "🇺🇸",
        lat: 40.015,
        lng: -105.2705,
        leadNames: ["Alice Setter"],
        leadSlugs: ["alice-setter"],
        assistNames: [],
        assistSlugs: [],
        lengthMeters: 42,
        dateSet: "2025-02-10",
      },
      "apexparkourworld.com",
    );
    expect(spotSvg).toContain("SPEED COURSE");
    expect(spotSvg).toContain("Boulder Rail");
    const spotPng = renderSvgToPng(spotSvg);
    expect(spotPng.byteLength).toBeGreaterThan(1000);
    expect(Array.from(spotPng.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("maintains 1:1 courseId dictionary parity between computeAPWState and serializeDirectorySnapshot and strips/reconstructs setterSearchKey", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter",
      'Alpha Line,Denver,USA,"39.7392, -104.9903",2025-01-10,Setter Sam',
      'Beta Line,Denver,USA,"39.7400, -104.9910",2025-01-12,Setter Sam',
      // Unmapped course (no coords) should still be searchable via setterCourseIds after hydration
      "Unmapped Secret Vault,Osaka,Japan,,2025-01-15,Setter Sam",
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Beta Line,Runner Pat,12.1,M,2025-02-01",
    ].join("\n");

    const fullState = computeAPWState(emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }));
    const dirWire = serializeDirectorySnapshot(fullState);

    // P3 #17: setterSearchKey is stripped from wire payload to reduce transfer bloat
    const wireSam = dirWire.allAthletes.find((a) => a.slug === "setter-sam")!;
    expect(wireSam.setterSearchKey).toBeUndefined();
    expect(wireSam.setterCourseIds?.length).toBe(3);

    const hydrated = hydrateSnapshot(dirWire);

    // P0 #1: Full athlete from server (/api/athletes/:slug) has IDENTICAL courseIds to hydrated directory spots
    const fullPat = fullState.allAthletes.find((a) => a.slug === "runner-pat")!;
    const hAlpha = hydrated.spots.find((s) => s.name === "Alpha Line")!;
    const hBeta = hydrated.spots.find((s) => s.name === "Beta Line")!;
    expect(fullPat.courseIds).toContain(hBeta.courseId);
    expect(fullPat.courseIds).not.toContain(hAlpha.courseId);

    // P3 #17: Hydrated setterSearchKey reconstructs mapped AND unmapped course names + geography
    const hSam = hydrated.allAthletes.find((a) => a.slug === "setter-sam")!;
    expect(hSam.setterSearchKey).toContain("alpha line");
    expect(hSam.setterSearchKey).toContain("unmapped secret vault");
    expect(hSam.setterSearchKey).toContain("osaka");
    expect(hSam.setterSearchKey).toContain("japan");
  });

  it("keeps same-name courses in different cities distinct with disambiguated slugs, tracks mappedSpots, and emits spot ticker events", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter",
      'Park Loop,Denver,USA,"39.7392, -104.9903",2025-03-01,Alice Setter',
      'Park Loop,Austin,USA,"30.2672, -97.7431",2025-03-05,Alice Setter',
      "Unmapped Courtyard,Chicago,USA,,2025-03-10,Alice Setter",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv }));
    expect(state.spots).toHaveLength(2);
    expect(state.kpiStats.totalSpots).toBe(3);
    expect(state.kpiStats.mappedSpots).toBe(2);

    const slugs = state.spots.map((s) => s.slug).sort();
    expect(slugs[0]).not.toBe(slugs[1]);
    expect(slugs.some((s) => s.includes("denver"))).toBe(true);
    expect(slugs.some((s) => s.includes("austin"))).toBe(true);

    const alice = state.allAthletes.find((a) => a.slug === "alice-setter")!;
    expect(alice.setterStats?.totalSets).toBe(3);

    // P2 #15: Newly set courses emit "spot" TickerEvent items (mapped spots carry spotId; unmapped omit it)
    const spotEvents = state.recentEvents.filter((ev) => ev.type === "spot");
    expect(spotEvents.length).toBe(3);
    const mappedSpotEvents = spotEvents.filter((ev) => Boolean(ev.spotId));
    const unmappedSpotEvents = spotEvents.filter((ev) => !ev.spotId);
    expect(mappedSpotEvents).toHaveLength(2);
    expect(unmappedSpotEvents).toHaveLength(1);

    // P2 #12: buildSetterLocations aggregates countries, cities, and counts cleanly
    const setterLocs = buildSetterLocations(
      alice.setterCourses || [],
      state.spots,
      alice.slug,
      alice.setterStats?.countries,
      alice.setterStats?.cities,
    );
    expect(setterLocs.isFallback).toBe(false);
    expect(setterLocs.totalCountries).toBe(1);
    expect(setterLocs.totalCities).toBe(3);
    expect(setterLocs.countries[0].runCount).toBe(3);
  });

  it("parses DMS/hemisphere/parenthesized coordinates, extracts Google Maps URL coords, and cleans setter names", () => {
    // Decimal & parenthesized
    expect(parseCoordinates("(40.0150, -105.2705)")).toEqual({ lat: 40.015, lng: -105.2705 });
    // Degree-symbol hemispheres
    expect(parseCoordinates("40.0150° N, 105.2705° W")).toEqual({ lat: 40.015, lng: -105.2705 });
    // DMS format
    const dms = parseCoordinates(`40°00'54"N 105°16'14"W`);
    expect(dms).not.toBeNull();
    expect(dms!.lat).toBeCloseTo(40.015, 2);
    expect(dms!.lng).toBeCloseTo(-105.2705, 2);

    // Google Maps URL fallbacks
    expect(
      extractCoordinatesFromMapsUrl(
        "https://www.google.com/maps/place/Test/@39.7392,-104.9903,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d39.7395!4d-104.9908",
      ),
    ).toEqual({ lat: 39.7395, lng: -104.9908 });
    expect(
      extractCoordinatesFromMapsUrl("https://www.google.com/maps/@35.6762,139.6503,15z"),
    ).toEqual({ lat: 35.6762, lng: 139.6503 });
    expect(
      extractCoordinatesFromMapsUrl("https://maps.google.com/?q=51.5074,-0.1278"),
    ).toEqual({ lat: 51.5074, lng: -0.1278 });

    // Setter name cleaning
    expect(splitSetterNames("@Alice (Lead), Bob (Assist) & Cara*.")).toEqual([
      "Alice",
      "Bob",
      "Cara",
    ]);
  });

  it("computes filter-aware setter competition rank metrics in getSortMetric", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter,Assistant Setter",
      'S1,Denver,USA,"39.73,-104.99",2025-01-01,Setter A,Setter B',
      'S2,Denver,USA,"39.74,-104.99",2025-01-02,Setter A,',
    ].join("\n");
    const skillCoursesCsv = [
      "Challenge,City,Country,Coords,Date Set,Lead Setter,Assistant Setter",
      'K1,Denver,USA,"39.75,-104.99",2025-01-03,Setter B,Setter A',
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, skillCoursesCsv }));
    const setterA = state.allAthletes.find((a) => a.slug === "setter-a")!;
    const setterB = state.allAthletes.find((a) => a.slug === "setter-b")!;

    // Overall total: A has 3 (2 speed lead + 1 skill assist), B has 2 (1 speed assist + 1 skill lead)
    expect(getSortMetric(setterA, "setters", "total", "certs", "total", "all", "all")).toBe(3);
    expect(getSortMetric(setterB, "setters", "total", "certs", "total", "all", "all")).toBe(2);

    // Track = speed, Role = lead: A has 2, B has 0
    expect(getSortMetric(setterA, "setters", "total", "certs", "total", "speed", "lead")).toBe(2);
    expect(getSortMetric(setterB, "setters", "total", "certs", "total", "speed", "lead")).toBe(0);

    // Track = skill, Role = lead: A has 0, B has 1
    expect(getSortMetric(setterA, "setters", "total", "certs", "total", "skill", "lead")).toBe(0);
    expect(getSortMetric(setterB, "setters", "total", "certs", "total", "skill", "lead")).toBe(1);

    // Track = all, Role = lead: A has 2, B has 1
    expect(getSortMetric(setterA, "setters", "total", "certs", "total", "all", "lead")).toBe(2);
    expect(getSortMetric(setterB, "setters", "total", "certs", "total", "all", "lead")).toBe(1);
  });

  it("decodes route segments safely, resolves spots by id or slug, and renders canonical /map/:slug OG footers", () => {
    expect(safeDecodeRouteSegment("%E0%A4%A")).toBeNull();
    expect(safeDecodeRouteSegment("Boulder%20Rail")).toBe("Boulder Rail");

    const spots = [
      {
        id: "speed-boulder-rail",
        slug: "boulder-rail",
        track: "speed" as const,
        name: "Boulder Rail",
        city: "Boulder",
        country: "USA",
        flag: "🇺🇸",
        lat: 40.015,
        lng: -105.2705,
        leadNames: ["Alice"],
        leadSlugs: ["alice"],
        assistNames: [],
        assistSlugs: [],
      },
    ];
    const byId = new Map([["speed-boulder-rail", spots[0]]]);

    expect(resolveSpotLookup("speed-boulder-rail", spots, byId)?.slug).toBe("boulder-rail");
    expect(resolveSpotLookup("boulder-rail", spots, byId)?.id).toBe("speed-boulder-rail");
    expect(resolveSpotLookup("BOULDER-RAIL", spots, byId)?.id).toBe("speed-boulder-rail");
    expect(resolveSpotLookup("nonexistent", spots, byId)).toBeNull();

    const svg = buildSpotOgSvg(spots[0], "apexparkourworld.com");
    expect(svg).toContain("apexparkourworld.com/map/boulder-rail");
    expect(svg).not.toContain("/map?spot=");
  });

  it("emits Schema.org nationality strictly from homeCountry or flag rather than arbitrary visited countries", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Flag",
      "Tokyo Rail,Tokyo,Japan,🇯🇵",
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Tokyo Rail,Traveler No Flag,11.0,M,2025-02-01",
    ].join("\n");
    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }));
    const athlete = state.players[0];
    // Simulate a profile with visited countries but no homeCountry and no flag
    const noHome = { ...athlete, flag: undefined, homeCountry: undefined, countries: ["Japan", "France"] };
    const ldNoHome = buildAthleteJsonLd(
      noHome,
      "https://apexparkourworld.com/players/traveler",
      "https://apexparkourworld.com/api/og.png",
      "player",
    );
    expect(ldNoHome.nationality).toBeUndefined();

    const withHome = { ...noHome, homeCountry: "USA" };
    const ldWithHome = buildAthleteJsonLd(
      withHome,
      "https://apexparkourworld.com/players/traveler",
      "https://apexparkourworld.com/api/og.png",
      "player",
    );
    expect(ldWithHome.nationality).toBe("USA");
  });

  it("unifies cleared spot matching across punctuation drift and same-name courses in different cities", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter",
      'Park Loop,Denver,USA,"39.7392, -104.9903",2025-03-01,Alice Setter',
      'Park Loop,Austin,USA,"30.2672, -97.7431",2025-03-05,Alice Setter',
      'Skyline Vault!,Boulder,USA,"40.0150, -105.2705",2025-03-06,Alice Setter',
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,City,Country",
      "Park Loop,Denver Runner,10.5,M,2025-04-01,Denver,USA",
      "Skyline Vault,Denver Runner,11.2,M,2025-04-02,Boulder,USA",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }));
    const denverSpot = state.spots.find((s) => s.city === "Denver")!;
    const austinSpot = state.spots.find((s) => s.city === "Austin")!;
    const skylineSpot = state.spots.find((s) => s.city === "Boulder")!;
    const runner = state.players.find((p) => p.slug === "denver-runner")!;

    // Distinct courseIds for same-name courses in different cities
    expect(denverSpot.courseId).not.toBe(austinSpot.courseId);
    expect(runner.courseIds).toContain(denverSpot.courseId);
    expect(runner.courseIds).not.toContain(austinSpot.courseId);
    expect(runner.courseIds).toContain(skylineSpot.courseId);

    // Unified doesRunMatchSpot matches punctuation-stripped name and disambiguates city collision
    const colliding = getCollidingSpotNameKeys(state.spots);
    expect(colliding.has("speed:park loop")).toBe(true);
    expect(runner.runs.some((r) => doesRunMatchSpot(r, denverSpot, colliding))).toBe(true);
    expect(runner.runs.some((r) => doesRunMatchSpot(r, austinSpot, colliding))).toBe(false);
    expect(runner.runs.some((r) => doesRunMatchSpot(r, skylineSpot, colliding))).toBe(true);
  });

  it("preserves same-day spot + milestone lanes, summarizes multi-spot days with co-leads, and clamps future dates", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter",
      'Future Spot,Denver,USA,"39.73,-104.99",2029-05-01,Alice Setter',
      'Spot One,Denver,USA,"39.74,-104.99",2025-05-10,"Alice Setter, Bob Setter"',
      'Spot Two,Denver,USA,"39.75,-104.99",2025-05-10,Alice Setter',
    ].join("\n");
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date",
      "Spot One,Alice Setter,10.0,M,2025-05-10",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }));

    // Future-dated spot is excluded from recentEvents
    expect(state.recentEvents.some((e) => e.title === "Future Spot")).toBe(false);

    // Both the spot event AND the run activity event on 2025-05-10 are preserved in separate lanes
    const may10 = state.recentEvents.filter((e) => e.date === "2025-05-10");
    const may10Spot = may10.find((e) => e.type === "spot");
    const may10Run = may10.find((e) => e.type === "run");
    expect(may10Spot).toBeDefined();
    expect(may10Run).toBeDefined();
    expect(may10Spot?.subtitle).toContain("(+1 more spot)");
    expect(may10Spot?.subtitle).toContain("+1 co-lead");
  });

  it("strips arbitrary parentheticals in splitSetterNames to prevent ghost setter profiles", () => {
    expect(
      splitSetterNames("Ryan Ford (Denver), Jane Doe (co-designer) & @Alex (USA)"),
    ).toEqual(["Ryan Ford", "Jane Doe", "Alex"]);
  });

  it("scopes setter stats and geography to active country, track, and role filters", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter,Assistant Setter",
      'US Speed 1,Denver,USA,"39.73,-104.99",2025-01-01,Global Setter,',
      'JP Speed 1,Tokyo,Japan,"35.67,139.65",2025-01-02,Global Setter,',
      'JP Speed 2,Osaka,Japan,"34.69,135.50",2025-01-03,,Global Setter',
    ].join("\n");
    const skillCoursesCsv = [
      "Challenge,City,Country,Coords,Date Set,Lead Setter",
      'US Skill 1,Boulder,USA,"40.01,-105.27",2025-01-04,Global Setter',
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, skillCoursesCsv }));
    const setter = state.allAthletes.find((a) => a.slug === "global-setter")!;

    const usaMap = computeScopedSetterStatsMap(state.spots, "USA", "all", "all")!;
    const usaStats = usaMap.get("global-setter")!;
    expect(usaStats.totalSets).toBe(2);
    expect(usaStats.speedSets).toBe(1);
    expect(usaStats.skillSets).toBe(1);
    expect(usaStats.uniqueCountries).toBe(1);
    expect(usaStats.uniqueCities).toBe(2);
    expect(
      getSortMetric(setter, "setters", "total", "certs", "total", "all", "all", usaStats),
    ).toBe(2);

    const jpLeadMap = computeScopedSetterStatsMap(state.spots, "Japan", "speed", "lead")!;
    const jpLeadStats = jpLeadMap.get("global-setter")!;
    expect(jpLeadStats.totalSets).toBe(1);
    expect(jpLeadStats.uniqueCities).toBe(1);
  });

  it("invalidates hydrated setterCourses in useDataStore when spot metadata changes without changing spot count", () => {
    const initialCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter,Rules",
      'Rail Line,Denver,USA,"39.73,-104.99",2025-01-01,Cache Setter,https://youtu.be/oldrules001',
    ].join("\n");
    const updatedCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter,Rules",
      'Rail Line,Denver,USA,"39.73,-104.99",2025-01-01,Cache Setter,https://youtu.be/newrules002',
    ].join("\n");

    const fullInitial = computeAPWState(emptyPayloads({ speedCoursesCsv: initialCsv }));
    const dirInitial = hydrateSnapshot(serializeDirectorySnapshot(fullInitial));
    const dirUpdated = hydrateSnapshot(
      serializeDirectorySnapshot(computeAPWState(emptyPayloads({ speedCoursesCsv: updatedCsv }))),
    );

    const store = useDataStore.getState();
    store.hydrateState(dirInitial);
    store.hydrateAthleteDetail(fullInitial.allAthletes.find((a) => a.slug === "cache-setter")!);
    expect(
      useDataStore.getState().bySlug["cache-setter"]?.setterCourses?.[0]?.rulesUrl,
    ).toBe("https://youtu.be/oldrules001");

    // Re-hydrate directory with updated spot rulesUrl (same spots.length = 1)
    store.hydrateState(dirUpdated);
    const refreshed = useDataStore.getState().bySlug["cache-setter"]!;
    expect(refreshed.detailsLoaded).toBe(false);
    expect(refreshed.setterCourses).toEqual([]);
  });

  it("generates deduplicated XML-escaped sitemap.xml and robots.txt for SEO discovery", () => {
    const xml = buildSitemapXml(
      [
        "https://apexparkourworld.com/",
        "https://apexparkourworld.com/players",
        "https://apexparkourworld.com/players",
        "https://apexparkourworld.com/map/a&b",
      ],
      "2026-11-28",
    );
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("<loc>https://apexparkourworld.com/</loc>");
    expect(xml).toContain("<loc>https://apexparkourworld.com/map/a&amp;b</loc>");
    expect(xml).toContain("<lastmod>2026-11-28</lastmod>");
    expect(xml.match(/<url>/g)?.length).toBe(3);

    const robots = buildRobotsTxt("https://apexparkourworld.com/");
    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain("Sitemap: https://apexparkourworld.com/sitemap.xml");
    expect(robots).not.toContain("//sitemap.xml");
  });

  it("exposes Apex Movement HQ link with theme handoff and guards against leaked aistudio public assets", () => {
    expect(CONFIG.LINKS.HQ).toBe("https://apexmovement.co");
    expect(buildSisterAppUrl(CONFIG.LINKS.HQ, { theme: "dark" })).toBe(
      "https://apexmovement.co?theme=dark",
    );

    const leakedDir = path.resolve(process.cwd(), "public", "assets", "aistudio");
    expect(fs.existsSync(leakedDir)).toBe(false);
  });

  it("attaches Foundations tabs for non-coach players and standalone Foundations athletes while skipping empty unknown tabs", () => {
    const make24Tab = (completedCount: number) => {
      const rows = [",ATHLETE,☑️,VIDEO PROOF?,DATE"];
      for (let i = 1; i <= 24; i++) {
        const done = i <= completedCount;
        rows.push(
          `,${i}. Foundations drill ${i},${done ? "TRUE" : "FALSE"},${done ? `https://youtu.be/fndtab${String(i).padStart(5, "0")}` : "add link here"},add date here`,
        );
      }
      return rows.join("\n");
    };

    const state = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: [
          "Course,Player,Time,Division,Date,Flag,Video proof",
          "Boulder Plaza,Player Only,12.1,M,2026-04-01,🇺🇸,https://youtu.be/spdonly0001",
        ].join("\n"),
        memberTabs: [
          { name: "Player Only", csv: make24Tab(12) },
          { name: "Standalone Grad", csv: make24Tab(24) },
          { name: "Empty Template", csv: make24Tab(0) },
        ],
      }),
    );

    const player = state.allAthletes.find((a) => a.name === "Player Only");
    expect(player?.foundations?.completedCount).toBe(12);
    expect(player?.foundations?.totalCount).toBe(24);
    expect(player?.foundations?.earned).toBe(false);

    const standalone = state.allAthletes.find((a) => a.name === "Standalone Grad");
    expect(standalone).toBeDefined();
    expect(standalone?.foundations?.earned).toBe(true);
    expect(standalone?.foundations?.completedCount).toBe(24);
    expect(state.kpiStats.totalFoundationsEarned).toBe(1);
    expect(state.kpiStats.totalFoundationsProofs).toBe(36);

    // Empty 0/24 tab for an unknown name must not pollute allAthletes
    expect(state.allAthletes.find((a) => a.name === "Empty Template")).toBeUndefined();
  });

  it("migrates legacy styleRuns/styleLevel/SPD/SKL/STL snapshots cleanly in hydrateSnapshot", () => {
    const state = computeAPWState(
      emptyPayloads({
        freeLiveFeedCsv: [
          "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country",
          "2026-04-01,Legacy Athlete,✅,F,Spring Jam,https://youtu.be/legacyfree1,Denver,CO,USA",
        ].join("\n"),
      }),
    );
    const wire = serializeSnapshot(state);

    // Simulate pre-v5 cached snapshot shape with styleRuns/styleLevel, track: "style", and STL/SPD/SKL audits
    const legacyAthlete = {
      ...wire.allAthletes[0],
      styleRuns: 4,
      styleLevel: 4,
      runs: wire.allAthletes[0].runs.map((r) => ({ ...r, track: "style" })),
      audits: wire.allAthletes[0].audits.map((a) => ({ ...a, track: "STL" })),
    } as unknown as (typeof wire.allAthletes)[number];
    delete (legacyAthlete as unknown as Record<string, unknown>).freeRuns;
    delete (legacyAthlete as unknown as Record<string, unknown>).freeLevel;

    const legacyKpi = {
      ...wire.kpiStats,
      totalStyleRuns: 4,
    } as unknown as typeof wire.kpiStats;
    delete (legacyKpi as unknown as Record<string, unknown>).totalFreeRuns;

    const legacyWire = {
      ...wire,
      allAthletes: [legacyAthlete],
      recentEvents: wire.recentEvents.map((ev) => ({ ...ev, track: "style" as const })),
      kpiStats: legacyKpi,
    } as unknown as typeof wire;

    const hydrated = hydrateSnapshot(legacyWire);
    const migrated = hydrated.players[0];
    expect(migrated.freeRuns).toBe(4);
    expect(migrated.freeLevel).toBe(4);
    expect(migrated.runs[0].track).toBe("free");
    expect(migrated.audits[0].track).toBe("FRE");
    expect(hydrated.kpiStats.totalFreeRuns).toBe(4);
    expect(hydrated.recentEvents[0].track).toBe("free");
  });

  it("preserves athlete gender and flag when restoring Foundations from previousBySlug without primary run feeds", () => {
    const memberCsv = [
      "ColA,Assignment,Done,Video Proof,Date",
      ...Array.from({ length: 24 }, (_, i) =>
        `,${i + 1}. Foundations drill ${i + 1},TRUE,https://youtu.be/fndrest${String(i + 1).padStart(4, "0")},2026-03-${String((i % 28) + 1).padStart(2, "0")}`,
      ),
    ].join("\n");

    const initial = computeAPWState(
      emptyPayloads({
        speedLiveFeedCsv: [
          "Course,Player,Time,Division,Date,Flag,Video proof",
          "Boulder Plaza,Clara Vane,13.4,F,2026-03-01,🇫🇷,https://youtu.be/claraspd001",
        ].join("\n"),
        memberTabs: [{ name: "Clara Vane", csv: memberCsv }],
      }),
    );

    const claraInitial = initial.allAthletes.find((a) => a.slug === "clara-vane")!;
    expect(claraInitial.gender).toBe("women");
    expect(claraInitial.flag).toBe("🇫🇷");
    expect(claraInitial.foundations?.earned).toBe(true);

    // Fallback compute where primary run feeds and memberTabs are omitted: gender & flag must survive intact
    const prevMap = new Map(initial.allAthletes.map((a) => [a.slug, a]));
    const fallback = computeAPWState(emptyPayloads({ memberTabs: [] }), prevMap);
    const claraRestored = fallback.allAthletes.find((a) => a.slug === "clara-vane")!;
    expect(claraRestored).toBeDefined();
    expect(claraRestored.gender).toBe("women");
    expect(claraRestored.flag).toBe("🇫🇷");
    expect(claraRestored.foundations?.earned).toBe(true);
  });

  it("breaks same-day LIVE FEED chronological ties using newest-first feedOrder for repeat PRs, milestone audits, and cross-athlete spot.firstClear pioneers", () => {
    const speedCoursesCsv = [
      "Course,City,State,Country,Lead Setter,Coords,Date Set",
      'Civic Rail,Denver,CO,USA,Setter One,"39.7392, -104.9903",2026-05-01',
      'Civic Wall,Denver,CO,USA,Setter One,"39.7401, -104.9910",2026-05-01',
    ].join("\n");

    // LIVE FEED is ordered newest-first (top row = latest submission on 2026-06-15, bottom row = earliest on 2026-06-15)
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Flag,Video proof",
      // Latest on 2026-06-15: Zara logs a faster PR #2 on Civic Rail, and Aaron clears Civic Rail AFTER Zara
      "Civic Rail,Aaron Follower,12.10,M,2026-06-15,🇺🇸,https://youtu.be/aaronclear01",
      "Civic Rail,Zara Pioneer,11.40,F,2026-06-15,🇺🇸,https://youtu.be/zarapr20001",
      "Civic Wall,Zara Pioneer,14.20,F,2026-06-15,🇺🇸,https://youtu.be/zarawall001",
      // Earliest on 2026-06-15 (bottom of sheet): Zara's very first run & the true pioneer clear of Civic Rail
      "Civic Rail,Zara Pioneer,12.80,F,2026-06-15,🇺🇸,https://youtu.be/zarafirst01",
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedCoursesCsv, speedLiveFeedCsv }));
    const zara = state.players.find((p) => p.slug === "zara-pioneer")!;
    expect(zara).toBeDefined();

    // zara.runs retains newest-first sheet order, while sortedRuns processes oldest-first (zarafirst01 -> zarawall001 -> zarapr20001)
    expect(zara.runs.map((r) => r.videoUrl)).toEqual([
      "https://youtu.be/zarapr20001",
      "https://youtu.be/zarawall001",
      "https://youtu.be/zarafirst01",
    ]);
    // Earliest run of the day (zarafirst01, bottom row) is PR #1 (repeatIndex undefined); top row (zarapr20001) is PR #2
    expect(zara.runs.find((r) => r.videoUrl === "https://youtu.be/zarafirst01")?.repeatIndex).toBeUndefined();
    expect(zara.runs.find((r) => r.videoUrl === "https://youtu.be/zarapr20001")?.repeatIndex).toBe(2);

    // Run #1 Milestone Audit must credit the earliest run of the day (zarafirst01), not the later PR
    const runOneAudit = zara.audits.find((a) => a.track === "SPE" && a.level === 1)!;
    expect(runOneAudit.courses[0].videoUrl).toBe("https://youtu.be/zarafirst01");

    // Cross-athlete same-day pioneer: Zara cleared Civic Rail earlier in the day than Aaron (despite 'aaron-follower' < 'zara-pioneer' alphabetically)
    const civicRailSpot = state.spots.find((s) => s.name === "Civic Rail")!;
    expect(civicRailSpot.firstClear?.athleteSlug).toBe("zara-pioneer");
    expect(civicRailSpot.firstClear?.videoUrl).toBe("https://youtu.be/zarafirst01");
  });

  it("extracts Google Drive file IDs across /file/u/n/d/ & docs.google.com, parses Instagram shortcodes, and resolves multi-provider video thumbnails", () => {
    expect(
      extractGoogleDriveFileId(
        "https://drive.google.com/file/u/1/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/view?usp=sharing",
      ),
    ).toBe("1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5");
    expect(
      extractGoogleDriveFileId(
        "https://docs.google.com/file/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/edit",
      ),
    ).toBe("1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5");
    expect(
      extractGoogleDriveFileId(
        "https://drive.google.com/open?id=1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5",
      ),
    ).toBe("1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5");
    expect(
      extractGoogleDriveFileId(
        "https://drive.google.com/drive/folders/1OtmDMyqMMDf5BQqzGpIuy8HZCoaIWVZT",
      ),
    ).toBeNull();

    expect(
      resolveVideoEmbed(
        "https://drive.google.com/file/u/2/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/view",
      )?.src,
    ).toBe("https://drive.google.com/file/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/preview");

    expect(extractInstagramShortcode("https://www.instagram.com/apexmovement/reel/C-p9JPNRRkP/")).toBe(
      "C-p9JPNRRkP",
    );
    expect(extractInstagramShortcode("https://www.instagram.com/p/CZztureJ672/")).toBe(
      "CZztureJ672",
    );
    expect(extractInstagramShortcode("https://www.instagram.com/tv/AbCdEf12345/")).toBe(
      "AbCdEf12345",
    );

    expect(resolveVideoThumbnailUrl("https://youtu.be/dQw4w9WgXcQ", "sm")).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    );
    expect(resolveVideoThumbnailUrl("https://youtu.be/dQw4w9WgXcQ", "lg")).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    expect(
      resolveVideoThumbnailUrl(
        "https://drive.google.com/file/u/0/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/view",
        "sm",
      ),
    ).toBe("https://lh3.googleusercontent.com/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5=w400");
    expect(
      resolveVideoThumbnailUrl(
        "https://drive.google.com/file/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5/view",
        "lg",
      ),
    ).toBe("https://lh3.googleusercontent.com/d/1AjnPr_mCILdR4GyCy-crHxIGKfyE7AK5=w800");
    expect(
      resolveVideoThumbnailUrl("https://www.instagram.com/reels/C-p9JPNRRkP/", "sm"),
    ).toBe("https://www.instagram.com/p/C-p9JPNRRkP/media/?size=m");
    expect(
      resolveVideoThumbnailUrl("https://www.instagram.com/p/CZztureJ672/", "lg"),
    ).toBe("https://www.instagram.com/p/CZztureJ672/media/?size=l");
  });

  it("quarantines (PENDING), unapproved, and off-catalog courses/runs across Speed, Skill, and Free feeds", () => {
    const speedCoursesCsv = [
      "Course,City,Country,Flag,Status,All-Time?",
      "Approved Speed,Denver,USA,🇺🇸,✅,✅",
      "Draft Speed (PENDING),Denver,USA,🇺🇸,⏳,✅",
      "Rejected Speed,Denver,USA,🇺🇸,❌,✅",
      "Inactive Speed,Denver,USA,🇺🇸,✅,❌",
    ].join("\n");

    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Status,Video",
      "Approved Speed,Clean Runner,11.2,M,2026-03-01,✅,https://youtu.be/cleanrun001",
      "Draft Speed (PENDING),Clean Runner,11.5,M,2026-03-02,✅,https://youtu.be/draftrun002",
      "Rejected Speed,Clean Runner,12.0,M,2026-03-03,✅,https://youtu.be/rejectrun03",
      "CRS-999,Clean Runner,12.1,M,2026-03-04,✅,https://youtu.be/crsdraft004",
      "Approved Speed,Pending Runner,12.5,M,2026-03-05,⏳,https://youtu.be/pendrun0005",
    ].join("\n");

    const skillCoursesCsv = [
      "Challenge,City,Country,Flag,Status,All-Time?",
      "Approved Skill,Boulder,USA,🇺🇸,✅,✅",
      "Pending Skill (PENDING),Boulder,USA,🇺🇸,⏳,✅",
      "Unlisted Skill,Boulder,USA,🇺🇸,✅,NO",
    ].join("\n");

    const skillLiveFeedCsv = [
      "Challenge,Player,✅ / ❌,Division,Date,Video",
      "Approved Skill,Clean Runner,✅,M,2026-03-06,https://youtu.be/cleanskil06",
      "Ghost Off-Catalog Skill,Clean Runner,✅,M,2026-03-07,https://youtu.be/ghostskil07",
      "Pending Skill (PENDING),Clean Runner,✅,M,2026-03-08,https://youtu.be/pendskil008",
      "Approved Skill,Pending Runner,⏳,M,2026-03-09,https://youtu.be/waitingsk09",
    ].join("\n");

    const freeLiveFeedCsv = [
      "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country",
      "2026-03-10,Clean Runner,✅,M,Denver Jam,https://youtu.be/cleanfree10,Denver,CO,USA",
      "2026-03-11,Clean Runner,⏳,M,Pending Jam,https://youtu.be/pendfree011,Denver,CO,USA",
      "2026-03-12,Clean Runner,✅,M,Draft Jam (PENDING),https://youtu.be/draftfree12,Denver,CO,USA",
    ].join("\n");

    const state = computeAPWState(
      emptyPayloads({
        speedCoursesCsv,
        speedLiveFeedCsv,
        skillCoursesCsv,
        skillLiveFeedCsv,
        freeLiveFeedCsv,
      }),
    );

    expect(state.players.map((p) => p.name)).toEqual(["Clean Runner"]);
    const clean = state.players[0];
    expect(clean.speedRuns).toBe(1);
    expect(clean.skillRuns).toBe(1);
    expect(clean.freeRuns).toBe(1);
    expect(clean.totalRuns).toBe(3);
    expect(state.kpiStats.totalSpots).toBe(3); // Approved Speed + Approved Skill + Denver Jam
  });
});

