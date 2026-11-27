import { describe, expect, it } from "vitest";
import {
  computeAPWState,
  extractCoachNamesFromCsv,
  parseSafeDate,
  type RawAPWPayloads,
} from "../apw-compute";
import {
  buildAthleteLocations,
  compareCoachesByCredentials,
  createSlug,
  extractYouTubeId,
  formatCoachCredentials,
  getAthleteDefaultSection,
  getCoachCertSummary,
  getEarnedCoachCertCount,
  getEarnedPlayerBelts,
  getEventMilestoneLevel,
  getHighestCoachBelt,
  getHighestPlayerBelt,
  getLevelConfig,
  getNextBeltTarget,
  hydrateSnapshot,
  isSafeHttpUrl,
  normalizeForSearch,
  resolveCountryFlag,
  resolveVideoEmbed,
  serializeDirectorySnapshot,
  serializeSnapshot,
} from "../apw-utils";
import { describeAthlete, escapeHtml, injectMetaTags } from "../apw-meta";

const emptyPayloads = (overrides: Partial<RawAPWPayloads> = {}): RawAPWPayloads => ({
  speedCoursesCsv: "",
  speedRankingsMCsv: "",
  speedRankingsFCsv: "",
  speedLiveFeedCsv: "",
  skillCoursesCsv: "",
  skillRankingsMCsv: "",
  skillRankingsFCsv: "",
  skillLiveFeedCsv: "",
  coachesCsv: "",
  memberTabs: [],
  ...overrides,
});

describe("apw-utils belt progression & helpers", () => {
  it("maps every belt tier boundary accurately from 0 through 100+", () => {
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

  it("computes next belt target thresholds and progress percentages", () => {
    const zero = getNextBeltTarget(0);
    expect(zero.isMax).toBe(false);
    expect(zero.nextThreshold).toBe(1);
    expect(zero.remaining).toBe(1);
    expect(zero.progressPct).toBe(0);

    const midBlue = getNextBeltTarget(55);
    expect(midBlue.currentTier.label).toBe("Blue");
    expect(midBlue.nextTier.label).toBe("Purple");
    expect(midBlue.nextThreshold).toBe(60);
    expect(midBlue.remaining).toBe(5);
    expect(midBlue.progressPct).toBe(50);

    const ether = getNextBeltTarget(105);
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

  it("rejects spoofed hostnames and unsafe URL schemes in extractYouTubeId and resolveVideoEmbed", () => {
    expect(extractYouTubeId("https://evil.com/shorts/12345678901")).toBeNull();
    expect(extractYouTubeId("https://notyoutube.com/watch?v=12345678901")).toBeNull();
    expect(extractYouTubeId("javascript:alert(1)")).toBeNull();

    expect(resolveVideoEmbed("https://evil.com/shorts/12345678901")).toBeNull();
    expect(resolveVideoEmbed("https://evilinstagram.com/reel/C-p9JPNRRkP/")).toBeNull();
    expect(resolveVideoEmbed("https://notvimeo.com/123456789")).toBeNull();
    expect(resolveVideoEmbed("https://fakedrive.google.com.evil.org/file/d/abc/view")).toBeNull();
    expect(resolveVideoEmbed("javascript:alert(1)")).toBeNull();
  });

  it("picks the highest-ranked progression belt for players and coaches", () => {
    expect(getHighestPlayerBelt({ speedLevel: 0, skillLevel: 0, styleLevel: 0 })).toBeNull();

    const playerTop = getHighestPlayerBelt({ speedLevel: 14, skillLevel: 52, styleLevel: 3 });
    expect(playerTop?.trackLabel).toBe("Skill");
    expect(playerTop?.level).toBe(52);
    expect(playerTop?.config.label).toBe("Blue");
    expect(playerTop?.config.emoji).toBe("🔵");

    expect(getHighestCoachBelt({ l1: 0, strength: 0, speed: 0, l2: 0, total: 0 })).toBeNull();

    const coachTop = getHighestCoachBelt({ l1: 100, strength: 75, speed: 40, l2: 20, total: 235 });
    expect(coachTop?.trackLabel).toBe("L1");
    expect(coachTop?.level).toBe(100);
    expect(coachTop?.config.label).toBe("Ether");
    expect(coachTop?.config.emoji).toBe("🔳");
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
      "Certified: L1, Strength",
    );
    expect(
      formatCoachCredentials(
        { l1: 100, strength: 100, speed: 88, l2: 0, total: 288 },
        { compact: true, includeInProgress: true },
      ),
    ).toBe("Certified: L1, Str · Spd 88%");
    expect(formatCoachCredentials({ l1: 65, strength: 0, speed: 0, l2: 0, total: 65 })).toBe(
      "Coaching: L1 65%",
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

  it("returns 0, 1, 2, or 3 earned player belts in Speed -> Skill -> Style order", () => {
    expect(getEarnedPlayerBelts({ speedLevel: 0, skillLevel: 0, styleLevel: 0 })).toEqual([]);

    const one = getEarnedPlayerBelts({ speedLevel: 25, skillLevel: 0, styleLevel: 0 });
    expect(one.map((b) => [b.trackLabel, b.config.emoji])).toEqual([["Speed", "🟠"]]);

    const two = getEarnedPlayerBelts({ speedLevel: 25, skillLevel: 55, styleLevel: 0 });
    expect(two.map((b) => [b.trackLabel, b.config.emoji])).toEqual([
      ["Speed", "🟠"],
      ["Skill", "🔵"],
    ]);

    const three = getEarnedPlayerBelts({ speedLevel: 25, skillLevel: 55, styleLevel: 12 });
    expect(three.map((b) => [b.trackLabel, b.config.emoji])).toEqual([
      ["Speed", "🟠"],
      ["Skill", "🔵"],
      ["Style", "🟡"],
    ]);
  });

  it("extracts milestone levels from explicit metadata or event titles", () => {
    expect(
      getEventMilestoneLevel({ type: "milestone", milestoneLevel: 60, title: "Reached Level 60 SKILL" }),
    ).toBe(60);
    expect(
      getEventMilestoneLevel({ type: "milestone", title: "Reached Level 40 SPEED" }),
    ).toBe(40);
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
      { id: "4", track: "style", date: "2026-02-15", course: "C4", location: "Oaxaca, México", city: "Oaxaca", country: "México" },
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
    expect(summary.countries.find((c) => c.country === "México")?.flag).toBe("🇲🇽");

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
    expect(describeAthlete(state.coaches[1])).toBe("Certified: L1 · L2 26%");
  });

  it("enforces Foundations 26/26 badge across renamed (N/26) assignments and legacy Training Assignment rows", () => {
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Taylor Verified,100%,100%,100%,100%",
      "Sam MissingLink,50%,0%,0%,0%",
      "Legacy Athlete,100%,0%,0%,0%",
    ].join("\n");

    const renamedAssignments = [
      "Apply your quadrupedal movement (1/26)",
      "Apply your gallop landing (2/26)",
      "Apply your precision landing (3/26)",
      "Apply your forward roll (4/26)",
      "Build an earth route (5/26)",
      "Apply your back roll (6/26)",
      "Apply your auzinho or cartwheel (7/26)",
      "Apply your dismount (8/26)",
      "Apply your kong-up or top-out (9/26)",
      "Apply your rail balance (10/26)",
      "Apply your broad jump (11/26)",
      "Create a lava course (12/26)",
      "Apply your step vault (13/26)",
      "Apply your kong-up or kong vault (14/26)",
      "Create a vault combo (15/26)",
      "Apply your climb-down (16/26)",
      "Apply your wall run (17/26)",
      "Apply your underbar (18/26)",
      "Apply your pop vault (19/26)",
      "Apply your running or jumping climb-up (20/26)",
      "Apply your cat leap + climb-up (21/26)",
      "Practice/film a 10-second drill (22/26)",
      "Play/build/film a 5-10 move game of add-on (23/26)",
      "Set, complete, & film a parkour challenge (24/26)",
      "Complete & film a speed run (25/26)",
      "Set, complete, & film a freestyle parkour run (26/26)",
    ];

    const makeRenamedTab = (missingLinkIndex: number | null) => {
      const rows = [
        "ColA,Assignment,Done,Video Proof,Date",
        ",Mobility test: ankle dorsiflexion (R),TRUE,https://youtu.be/ignore00001,2025-04-01",
      ];
      renamedAssignments.forEach((title, idx) => {
        const i = idx + 1;
        const link =
          missingLinkIndex === i ? "Add link here" : `https://youtu.be/video${String(i).padStart(6, "0")}`;
        rows.push(`,"${title}",TRUE,${link},2025-04-${String((i % 28) + 1).padStart(2, "0")}`);
      });
      rows.push(",Coaching assignment 1,TRUE,https://youtu.be/ignore00002,2025-04-28");
      return rows.join("\n");
    };

    const makeLegacyTab = () => {
      const rows = ["ColA,Assignment,Done,Video Proof,Date"];
      for (let i = 1; i <= 26; i++) {
        rows.push(`,Training Assignment ${i},TRUE,https://youtu.be/legacy${String(i).padStart(5, "0")},2025-04-${String((i % 28) + 1).padStart(2, "0")}`);
      }
      return rows.join("\n");
    };

    const state = computeAPWState(
      emptyPayloads({
        coachesCsv,
        memberTabs: [
          { name: "Taylor Verified", csv: makeRenamedTab(null) },
          { name: "Sam MissingLink", csv: makeRenamedTab(14) },
          { name: "Legacy Athlete", csv: makeLegacyTab() },
        ],
      }),
    );

    const taylor = state.coaches.find((c) => c.name === "Taylor Verified")!;
    const sam = state.coaches.find((c) => c.name === "Sam MissingLink")!;
    const legacy = state.coaches.find((c) => c.name === "Legacy Athlete")!;

    expect(taylor.foundations?.earned).toBe(true);
    expect(taylor.foundations?.completedCount).toBe(26);
    expect(taylor.foundations?.totalCount).toBe(26);
    expect(taylor.foundations?.assignments[0].title).toBe("Apply your quadrupedal movement (1/26)");
    expect(taylor.foundations?.assignments[23].title).toBe("Set, complete, & film a parkour challenge (24/26)");
    expect(taylor.foundations?.assignments[25].title).toBe("Set, complete, & film a freestyle parkour run (26/26)");

    expect(sam.foundations?.earned).toBe(false);
    expect(sam.foundations?.completedCount).toBe(25);
    expect(sam.foundations?.assignments.find((a) => a.number === 14)?.checkedWithoutProof).toBe(true);
    expect(sam.foundations?.assignments.find((a) => a.number === 14)?.title).toBe("Apply your kong-up or kong vault (14/26)");

    expect(legacy.foundations?.earned).toBe(true);
    expect(legacy.foundations?.completedCount).toBe(26);
    expect(state.kpiStats.totalFoundationsEarned).toBe(2);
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
    const spdAudits = athlete.audits.filter((a) => a.track === "SPD");
    const sklAudits = athlete.audits.filter((a) => a.track === "SKL");

    expect(spdAudits.map((a) => a.level)).toEqual([1, 10, 20]);
    expect(spdAudits[0].courses).toHaveLength(1);
    expect(spdAudits[0].date).toBe("2025-01-01");
    expect(spdAudits[1].courses).toHaveLength(10);
    expect(spdAudits[1].date).toBe("2025-01-10");
    expect(spdAudits[2].courses).toHaveLength(10);
    expect(spdAudits[2].date).toBe("2025-01-20");

    expect(sklAudits.map((a) => a.level)).toEqual([1]);
    expect(sklAudits[0].courses).toHaveLength(1);
  });

  it("parses STYLE LIVE FEED tab, extracts Video proof links, merges ALL-CAPS players, and generates STL audits", () => {
    const speedCoursesCsv = "Course,City,State/Province,Country,Flag\nBoulder Rail,Boulder,CO,USA,🇺🇸";
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,🏴,Video",
      "Boulder Rail,Taylor Carpenter,11.2,F,2024-05-01,🇺🇸,https://youtu.be/speedvid001",
    ].join("\n");

    const styleRows = [
      ",,,,,,,,,,,,,,,,",
      "Date,Player,✅ / ❌,Division,Event,Video proof,City,State,Country,Filmer,Camera,Shoes,Challenge ID,Player ID,Send ID,Country,🏴",
    ];
    for (let i = 1; i <= 10; i++) {
      const day = String(i).padStart(2, "0");
      styleRows.push(
        `2025-06-${day},TAYLOR CARPENTER,✅,F,,https://www.youtube.com/shorts/stylevid${day}a,Golden,Colorado,USA,,,,,,,,`,
      );
    }
    styleRows.push(
      `2025-06-11,TAYLOR CARPENTER,❌,F,,https://www.youtube.com/shorts/failedvid11,Golden,Colorado,USA,,,,,,,,`,
    );
    styleRows.push(
      `2025-06-12,NEW STYLE PLAYER,✅,M,Summer Jam,https://www.youtube.com/shorts/newstyle012,Denver,Colorado,USA,,,,,,,,`,
    );

    const state = computeAPWState(
      emptyPayloads({
        speedCoursesCsv,
        speedLiveFeedCsv,
        styleLiveFeedCsv: styleRows.join("\n"),
      }),
    );

    const taylor = state.players.find((p) => p.slug === "taylor-carpenter")!;
    expect(taylor).toBeDefined();
    expect(taylor.name).toBe("Taylor Carpenter");
    expect(taylor.speedRuns).toBe(1);
    expect(taylor.styleRuns).toBe(10);
    expect(taylor.styleLevel).toBe(10);
    expect(taylor.totalRuns).toBe(11);
    expect(taylor.cities).toContain("Golden");

    const stlAudits = taylor.audits.filter((a) => a.track === "STL");
    expect(stlAudits.map((a) => a.level)).toEqual([1, 10]);
    expect(stlAudits[0].courses[0].videoUrl).toBe("https://www.youtube.com/shorts/stylevid01a");
    expect(stlAudits[0].courses[0].flag).toBe("🇺🇸");

    const styleOnly = state.players.find((p) => p.slug === "new-style-player")!;
    expect(styleOnly).toBeDefined();
    expect(styleOnly.name).toBe("New Style Player");
    expect(styleOnly.flag).toBe("🇺🇸");
    expect(styleOnly.runs[0].course).toBe("Summer Jam (Denver)");

    expect(state.kpiStats.totalStyleRuns).toBe(11);
    expect(state.kpiStats.totalRuns).toBe(12);
    expect(state.kpiStats.totalVideoProofs).toBe(12);
    // 1 Speed course ("Boulder Rail") + 2 unique Style courses ("Freestyle (Golden)" & "Summer Jam (Denver)")
    expect(state.kpiStats.totalSpots).toBe(3);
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
    const firstAudit = runner.audits.find((a) => a.track === "SPD" && a.level === 1)!;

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
      { label: "L1", value: 2 },
      { label: "STR", value: 1 },
      { label: "SPD", value: 1 },
      { label: "L2", value: 1 },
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
    for (let i = 1; i <= 26; i++) {
      memberTabRows.push(
        `,Training Assignment ${i},TRUE,https://youtu.be/dirvid${String(i).padStart(5, "0")},2025-02-01`,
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
    expect(runner.foundations?.completedCount).toBe(26);
    expect(runner.foundations?.assignments).toEqual([]);
    expect(runner.videoProofCount).toBe(27);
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
    for (let i = 1; i <= 26; i++) {
      rows.push(`,Training Assignment ${i},TRUE,https://youtu.be/keep${String(i).padStart(7, "0")},2025-03-01`);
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
    expect(degradedCoach.foundations?.completedCount).toBe(26);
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
    expect(desc).toBe("Speed Lvl 1 · Skill Lvl 0 · 1 total runs");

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
});
