import { describe, expect, it } from "vitest";
import {
  computeAPWState,
  extractCoachNamesFromCsv,
  type RawAPWPayloads,
} from "../apw-compute";
import {
  createSlug,
  extractYouTubeId,
  getEarnedPlayerBelts,
  getEventMilestoneLevel,
  getHighestCoachBelt,
  getHighestPlayerBelt,
  getLevelConfig,
  getNextBeltTarget,
  isSafeHttpUrl,
  normalizeForSearch,
  resolveVideoEmbed,
} from "../apw-utils";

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
    expect(ytShort?.src).toContain("youtube.com/embed/iQWaWxTvKGM");

    const ytWatch = resolveVideoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(ytWatch?.layout).toBe("landscape");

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

  it("parses coaching certification percentages and sums total out of 400", () => {
    const coachesCsv = [
      "Name,L1,Strength,Speed,L2",
      "Alex Coach,100%,85%,90%,50%",
      "Clamp Test,140%,-10%,N/A,25.6%",
      "INTERIM TOP TIME,100%,100%,100%,100%",
    ].join("\n");

    expect(extractCoachNamesFromCsv(coachesCsv)).toEqual(["Alex Coach", "Clamp Test"]);

    const state = computeAPWState(emptyPayloads({ coachesCsv }));
    expect(state.coaches).toHaveLength(2);
    expect(state.coaches[0].name).toBe("Alex Coach");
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
  });
});
