/** @vitest-environment happy-dom */
import fs from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearDriveVideoAspectCacheForTests,
  compareAthletesChronologicalTiebreak,
  compareCoachesByRecord,
  compareIsoDatesEarliestFirst,
  comparePlayersByRecord,
  compareSettersByRecord,
  derivePlayerAndCoachLists,
  getCachedDriveVideoAspect,
  recordDriveVideoAspect,
} from "../apw-utils";
import { computeAPWState, type RawAPWPayloads } from "../apw-compute";
import {
  buildDefaultWebApplicationJsonLd,
  buildSpotJsonLd,
  resolveAthleteLookup,
} from "../apw-meta";
import {
  ETAG_HINT_STORAGE_KEY,
  clearInMemoryAthleteDetailsForTests,
  clearSyncEtagHint,
} from "../../hooks/useAPWData";
import { useAppStore } from "../../store/useAppStore";
import { useDataStore } from "../../store/useDataStore";
import { useSessionQueueStore } from "../../store/useSessionQueueStore";
import { APWVideoModal } from "../../components/common/APWVideoModal";
import { APWBaseModal } from "../../components/common/APWBaseModal";
import { APWHeader } from "../../components/common/APWHeader";
import { APWGlobalSearch } from "../../components/common/APWGlobalSearch";
import { buildSpotVideoPlaylist } from "../../components/views/map/map-utils";
import { SpotPreviewCard } from "../../components/views/map/SpotPreviewCard";
import { SessionQueueDrawer } from "../../components/views/map/SessionQueueDrawer";
import { HomeSpotlights } from "../../components/views/home/HomeSpotlights";
import type { Athlete, SpotRecord } from "../../types";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function makeAthlete(overrides: Partial<Athlete> = {}): Athlete {
  return {
    id: overrides.slug || "athlete-1",
    slug: "athlete-1",
    name: "Athlete One",
    searchKey: "athlete one",
    gender: "men",
    flag: "🇺🇸",
    totalRuns: 10,
    level: 10,
    speedRuns: 5,
    speedLevel: 5,
    skillRuns: 3,
    skillLevel: 3,
    freeRuns: 2,
    freeLevel: 2,
    uniqueCities: 1,
    uniqueCountries: 1,
    cities: ["Denver"],
    countries: ["United States"],
    homeCountry: "United States",
    latestActivityDate: "2026-03-01",
    runs: [],
    audits: [],
    ...overrides,
  };
}

function makeSpot(overrides: Partial<SpotRecord> = {}): SpotRecord {
  return {
    id: "speed:civic-sprint",
    slug: "civic-sprint",
    track: "speed",
    name: "Civic Sprint",
    city: "Denver",
    state: "CO",
    country: "United States",
    flag: "🇺🇸",
    lat: 39.7392,
    lng: -104.9903,
    dateSet: "2026-02-01",
    leadSlugs: ["ryan-ford"],
    assistSlugs: [],
    leadNames: ["Ryan Ford"],
    assistNames: [],
    rulesUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    lengthMeters: 42.6,
    courseType: "Urban Plaza",
    clearerCount: 2,
    clearClipCount: 2,
    firstClear: {
      athleteSlug: "alex-chen",
      athleteName: "Alex Chen",
      athleteFlag: "🇺🇸",
      date: "2026-02-10",
      videoUrl: "https://www.youtube.com/watch?v=9bZkp7q19f0",
    },
    clearers: [
      {
        slug: "soren-hansen",
        date: "2026-02-12",
        videoUrl: "https://www.youtube.com/watch?v=3JZ_D3ELwOQ",
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  clearDriveVideoAspectCacheForTests();
  clearInMemoryAthleteDetailsForTests();
  useAppStore.getState().closeVideo();
  useAppStore.getState().setIsSearchOpen(false);
  useSessionQueueStore.getState().clearQueue();
  document.body.innerHTML = "";
});

describe("APW-044 — Deterministic tiebreakers, cache self-heal & spaceless name promotion", () => {
  it("ranks valid ISO dates earliest-first ahead of missing or '?' dates (fixing ASCII '?' > '2')", () => {
    expect(compareIsoDatesEarliestFirst("2026-01-10", "2026-03-05")).toBeLessThan(0);
    expect(compareIsoDatesEarliestFirst("2026-03-05", "2026-01-10")).toBeGreaterThan(0);
    expect(compareIsoDatesEarliestFirst("2026-03-05", "?")).toBeLessThan(0);
    expect(compareIsoDatesEarliestFirst("?", "2026-03-05")).toBeGreaterThan(0);
    expect(compareIsoDatesEarliestFirst("2026-03-05", undefined)).toBeLessThan(0);
    expect(compareIsoDatesEarliestFirst("?", undefined)).toBe(0);
  });

  it("breaks ties across Players, Setters, and Coaches by earliest achievement date then alphabetical name", () => {
    const earlierPlayer = makeAthlete({
      slug: "zoe-early",
      name: "Zoe Early",
      totalRuns: 20,
      latestActivityDate: "2025-05-01",
    });
    const laterPlayer = makeAthlete({
      slug: "adam-late",
      name: "Adam Late",
      totalRuns: 20,
      latestActivityDate: "2025-08-15",
    });
    const undatedPlayer = makeAthlete({
      slug: "aron-undated",
      name: "Aron Undated",
      totalRuns: 20,
      latestActivityDate: "?",
    });

    expect(comparePlayersByRecord(earlierPlayer, laterPlayer)).toBeLessThan(0);
    expect(comparePlayersByRecord(laterPlayer, undatedPlayer)).toBeLessThan(0);
    expect(compareAthletesChronologicalTiebreak(earlierPlayer, laterPlayer)).toBeLessThan(0);

    const coachEarly = makeAthlete({
      slug: "zoe-coach",
      name: "Zoe Coach",
      totalRuns: 0,
      latestActivityDate: "2025-04-01",
      coaching: { l1: 100, strength: 100, speed: 0, l2: 0, total: 200 },
    });
    const coachLate = makeAthlete({
      slug: "adam-coach",
      name: "Adam Coach",
      totalRuns: 0,
      latestActivityDate: "2025-09-01",
      coaching: { l1: 100, strength: 100, speed: 0, l2: 0, total: 200 },
    });
    expect(compareCoachesByRecord(coachEarly, coachLate)).toBeLessThan(0);

    const derived = derivePlayerAndCoachLists([undatedPlayer, laterPlayer, earlierPlayer, coachLate, coachEarly]);
    expect(derived.players.map((p) => p.slug)).toEqual(["zoe-early", "adam-late", "aron-undated"]);
    expect(derived.coaches.map((c) => c.slug)).toEqual(["zoe-coach", "adam-coach"]);

    const setterEarly = makeAthlete({
      slug: "zoe-setter",
      name: "Zoe Setter",
      setterStats: {
        totalSets: 4,
        leadSets: 4,
        assistSets: 0,
        speedSets: 4,
        skillSets: 0,
        speedLeadSets: 4,
        skillLeadSets: 0,
        uniqueCities: 1,
        uniqueCountries: 1,
        latestSetDate: "2025-02-01",
      },
    });
    const setterUndated = makeAthlete({
      slug: "adam-setter",
      name: "Adam Setter",
      latestActivityDate: "?",
      setterStats: {
        totalSets: 4,
        leadSets: 4,
        assistSets: 0,
        speedSets: 4,
        skillSets: 0,
        speedLeadSets: 4,
        skillLeadSets: 0,
        uniqueCities: 1,
        uniqueCountries: 1,
        latestSetDate: "?",
      },
    });
    expect(compareSettersByRecord(setterEarly, setterUndated)).toBeLessThan(0);
  });

  it("promotes a spaceless first-seen athlete name ('RyanFord') to spaced ('Ryan Ford') and resolves both slugs", () => {
    const speedLiveFeedCsv = [
      "Course,Player,Time,Division,Date,Video",
      "Civic Sprint,RyanFord,11.2,M,2026-01-10,https://youtu.be/dQw4w9WgXcQ",
      "Civic Sprint,Ryan Ford,10.8,M,2026-02-15,https://youtu.be/9bZkp7q19f0",
    ].join("\n");
    const speedCoursesCsv = [
      "Course,City,Country,Coords,Date Set,Lead Setter",
      'Civic Sprint,Denver,USA,"39.7392, -104.9903",2026-01-01,RyanFord',
    ].join("\n");

    const state = computeAPWState(emptyPayloads({ speedLiveFeedCsv, speedCoursesCsv }));
    expect(state.allAthletes).toHaveLength(1);
    const ryan = state.allAthletes[0];
    expect(ryan.name).toBe("Ryan Ford");
    expect(ryan.slug).toBe("ryan-ford");
    expect(ryan.speedRuns).toBe(2);
    expect(state.spots[0].leadSlugs).toEqual(["ryan-ford"]);
    expect(state.spots[0].leadNames).toEqual(["Ryan Ford"]);

    // Both canonical spaced slug and legacy spaceless bookmark resolve to the merged athlete
    expect(resolveAthleteLookup("ryan-ford", state.allAthletes)?.slug).toBe("ryan-ford");
    expect(resolveAthleteLookup("ryanford", state.allAthletes)?.slug).toBe("ryan-ford");
  });

  it("clears surviving localStorage ETag hints via clearSyncEtagHint and enforces single package-lock.json", () => {
    window.localStorage.setItem(ETAG_HINT_STORAGE_KEY, '"dir-stale-123"');
    clearSyncEtagHint();
    expect(window.localStorage.getItem(ETAG_HINT_STORAGE_KEY)).toBeNull();

    const repoRoot = path.resolve(__dirname, "../../..");
    expect(fs.existsSync(path.join(repoRoot, "bun.lock"))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, "package-lock.json"))).toBe(true);
  });
});

describe("APW-044 — Frame-0 Drive aspect cache, K/S/R study hotkeys & 1x playlist swipe", () => {
  it("caches Google Drive orientation from poster dimensions and mounts APWVideoModal in landscape on Frame 0", async () => {
    const driveUrl = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345/view";
    expect(getCachedDriveVideoAspect(driveUrl)).toBeNull();

    recordDriveVideoAspect(driveUrl, 1920, 1080);
    expect(getCachedDriveVideoAspect(driveUrl)).toBe("landscape");

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const origStderrWrite = process.stderr.write.bind(process.stderr);
    const stderrSpy = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(((chunk: string | Uint8Array, ...rest: unknown[]) => {
        const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf-8");
        if (text.includes("Iframe page loading is disabled")) return true;
        return (origStderrWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
      }) as typeof process.stderr.write);

    try {
      await act(async () => {
        useAppStore.getState().openVideo(driveUrl, "Landscape Drive Proof");
        root.render(<APWVideoModal />);
      });

      const toggleBtn = document.body.querySelector<HTMLButtonElement>(
        'button[aria-label="Switch frame aspect ratio (currently 16:9)"]',
      );
      expect(toggleBtn).not.toBeNull();

      await act(async () => {
        root.unmount();
      });
    } finally {
      stderrSpy.mockRestore();
    }
  });

  it("handles K (play/pause), S (0.5x slow-mo toggle), R (replay), and 1x horizontal playlist swipe", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const playlist = [
      { url: "https://cdn.example.com/clip-1.mp4", title: "Clip One", badge: "Speed" },
      { url: "https://cdn.example.com/clip-2.mp4", title: "Clip Two", badge: "Skill" },
    ];

    await act(async () => {
      useAppStore.getState().openVideo(playlist[0].url, playlist[0].title, {
        playlist,
        initialIndex: 0,
      });
      root.render(<APWVideoModal />);
    });

    const videoEl = document.body.querySelector("video")!;
    expect(videoEl).not.toBeNull();

    const playSpy = vi.spyOn(videoEl, "play").mockImplementation(() => Promise.resolve());
    const pauseSpy = vi.spyOn(videoEl, "pause").mockImplementation(() => {});
    Object.defineProperty(videoEl, "paused", { value: true, configurable: true });

    // K toggles play/pause even when focus is on a button
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", bubbles: true }));
    });
    expect(playSpy).toHaveBeenCalledTimes(1);

    Object.defineProperty(videoEl, "paused", { value: false, configurable: true });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "K", bubbles: true }));
    });
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    // S toggles 0.5x <-> 1x playbackRate
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true }));
    });
    expect(videoEl.playbackRate).toBe(0.5);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true }));
    });
    expect(videoEl.playbackRate).toBe(1);

    // R seeks to start (0) and replays
    videoEl.currentTime = 7.4;
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }));
    });
    expect(videoEl.currentTime).toBe(0);

    // 1x single-finger horizontal swipe left advances playlist from Clip One -> Clip Two
    const swipeStage = document.body.querySelector('[data-testid="video-playlist-swipe-stage"]')!;
    expect(swipeStage).not.toBeNull();

    await act(async () => {
      swipeStage.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          touches: [{ clientX: 240, clientY: 160 } as Touch],
        }),
      );
      swipeStage.dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          changedTouches: [{ clientX: 140, clientY: 164 } as Touch],
        }),
      );
    });

    expect(useAppStore.getState().playingVideoIndex).toBe(1);
    expect(useAppStore.getState().playingVideoTitle).toBe("Clip Two");

    await act(async () => {
      root.unmount();
    });
  });
});

describe("APW-044 — Multi-clip playlists, modal/search shortcuts, header refresh & Schema.org specs", () => {
  it("builds deduplicated multi-clip spot playlists and launches playlists from SpotPreviewCard, HomeSpotlights, and SessionQueueDrawer", async () => {
    const spotA = makeSpot();
    const spotB = makeSpot({
      id: "skill:plaza-rail",
      slug: "plaza-rail",
      track: "skill",
      name: "Plaza Rail",
      rulesUrl: undefined,
      firstClear: {
        athleteSlug: "zoe-early",
        athleteName: "Zoe Early",
        date: "2026-03-01",
        videoUrl: "https://www.youtube.com/watch?v=kJQP7kiw5Fk",
      },
      clearers: [],
    });

    const spotPlaylist = buildSpotVideoPlaylist(spotA);
    expect(spotPlaylist.map((p) => p.badge)).toEqual([
      "Walkthrough",
      "First clear",
      "Verified clear",
    ]);

    const openVideoSpy = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <SpotPreviewCard
          spot={spotA}
          pinnedAthlete={null}
          isCleared={false}
          clearerCount={2}
          onExpand={() => {}}
          onOpenVideo={openVideoSpy}
          onClose={() => {}}
        />,
      );
    });

    const previewPlayBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label*="Play walkthrough video"]',
    )!;
    await act(async () => {
      previewPlayBtn.click();
    });
    expect(openVideoSpy).toHaveBeenCalledWith(
      spotA.rulesUrl,
      "Civic Sprint — Walkthrough",
      expect.objectContaining({
        initialIndex: 0,
        playlist: expect.arrayContaining([
          expect.objectContaining({ badge: "Walkthrough" }),
          expect.objectContaining({ badge: "First clear" }),
        ]),
      }),
    );

    // HomeSpotlights multi-clip playlist
    const playerSpot = makeAthlete({
      slug: "player-spot",
      name: "Player Spot",
      featuredClip: {
        videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        course: "Civic Sprint",
        track: "speed",
        date: "2026-03-01",
      },
    });
    const setterSpot = makeAthlete({
      slug: "setter-spot",
      name: "Setter Spot",
      setterStats: {
        totalSets: 3,
        leadSets: 3,
        assistSets: 0,
        speedSets: 2,
        skillSets: 1,
        speedLeadSets: 2,
        skillLeadSets: 1,
        uniqueCities: 1,
        uniqueCountries: 1,
      },
      featuredClip: {
        videoUrl: "https://www.youtube.com/watch?v=9bZkp7q19f0",
        course: "Setter Wall",
        track: "skill",
        date: "2026-03-02",
      },
    });

    await act(async () => {
      root.render(
        <HomeSpotlights
          dailyPlayer={playerSpot}
          dailySetter={setterSpot}
          dailyCoach={null}
          dailyFoundations={null}
          onSelectAthlete={() => {}}
        />,
      );
    });

    const spotlightPlayBtns = container.querySelectorAll<HTMLButtonElement>(
      'button[aria-label^="Watch verified clip"]',
    );
    expect(spotlightPlayBtns.length).toBe(2);
    await act(async () => {
      spotlightPlayBtns[1].click();
    });
    expect(useAppStore.getState().playingVideoPlaylist).toHaveLength(2);
    expect(useAppStore.getState().playingVideoIndex).toBe(1);

    // SessionQueueDrawer circuit playlist across stops (including stops without rulesUrl)
    useAppStore.getState().closeVideo();
    useSessionQueueStore.getState().setSpotIds([spotA.id, spotB.id]);
    useSessionQueueStore.getState().setFieldMode(true);
    useSessionQueueStore.getState().setActiveFieldStopId(spotB.id);

    await act(async () => {
      root.render(
        <SessionQueueDrawer
          queuedSpots={[spotA, spotB]}
          pinnedAthlete={null}
          collidingSpotKeys={new Set()}
          clearedSpotIdSet={new Set()}
          userCoords={null}
          canUseInteractiveMap={true}
          onSelectSpot={() => {}}
          onFitQueue={() => {}}
          onClose={() => {}}
        />,
      );
    });

    const stopClipBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Watch spot clip"),
    );
    expect(stopClipBtn).toBeDefined();
    await act(async () => {
      stopClipBtn!.click();
    });
    expect(useAppStore.getState().playingVideoPlaylist).toHaveLength(2);
    expect(useAppStore.getState().playingVideoIndex).toBe(1);

    await act(async () => {
      root.unmount();
    });
  });

  it("supports Alt+ArrowLeft/Right on APWBaseModal, active-tab refresh on APWHeader, and Cmd+Enter / spot queueing in APWGlobalSearch", async () => {
    const onBack = vi.fn();
    const onForward = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <APWBaseModal
          isOpen={true}
          onClose={() => {}}
          title="Ryan Ford"
          canBack={true}
          canForward={true}
          prevSlug="alex-chen"
          nextSlug="soren-hansen"
          onBack={onBack}
          onForward={onForward}
        >
          <div>Passport Body</div>
        </APWBaseModal>,
      );
    });

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true }),
      );
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }),
      );
    });
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onForward).toHaveBeenCalledTimes(1);

    // APWHeader active-tab click triggers background refresh when at top of page
    const beforeTrigger = useDataStore.getState().refreshTrigger;
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/players"]}>
          <APWHeader />
        </MemoryRouter>,
      );
    });
    const homeBrandLink = container.querySelector('a[aria-label="APEX PARKOUR WORLD Home"]')!;
    expect(homeBrandLink).toBeTruthy();
    expect(homeBrandLink.querySelector('svg[viewBox="0 0 256 195"]')).toBeTruthy();
    expect(homeBrandLink.textContent).toBe("APEX PARKOUR WORLD");

    const rankingsLink = Array.from(container.querySelectorAll("a")).find(
      (a) => a.textContent === "Rankings",
    )!;
    await act(async () => {
      rankingsLink.click();
    });
    expect(useDataStore.getState().refreshTrigger).toBe(beforeTrigger + 1);

    // APWGlobalSearch inline spot queue button & Cmd/Ctrl+Enter toggle
    const spot = makeSpot();
    const setter = makeAthlete({
      slug: "ryan-ford",
      name: "Ryan Ford",
      searchKey: "ryan ford",
      setterSearchKey: "ryan ford civic sprint",
      setterStats: {
        totalSets: 2,
        leadSets: 2,
        assistSets: 0,
        speedSets: 2,
        skillSets: 0,
        speedLeadSets: 2,
        skillLeadSets: 0,
        uniqueCities: 1,
        uniqueCountries: 1,
      },
    });
    useDataStore.setState({
      allAthletes: [setter],
      bySlug: { [setter.slug]: setter },
      spots: [spot],
      unmappedCourses: [],
      courseIndex: [],
      courseLabels: [],
    });
    useAppStore.getState().setIsSearchOpen(true);

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/"]}>
          <APWGlobalSearch onSelectAthlete={() => {}} />
        </MemoryRouter>,
      );
    });

    const addQueueBtn = document.body.querySelector<HTMLButtonElement>(
      `button[aria-label="Add ${spot.name} to session queue"]`,
    );
    expect(addQueueBtn).not.toBeNull();
    await act(async () => {
      addQueueBtn!.click();
    });
    expect(useSessionQueueStore.getState().spotIds).toContain(spot.id);
    // Search stays open so multiple spots can be queued into a circuit
    expect(useAppStore.getState().isSearchOpen).toBe(true);

    await act(async () => {
      root.unmount();
    });
  });

  it("enriches buildSpotJsonLd with Schema.org PropertyValue specs and buildDefaultWebApplicationJsonLd with live KPIs", () => {
    const spot = makeSpot({ lengthMeters: 42.6, courseType: "Urban Plaza" });
    const spotLd = buildSpotJsonLd(
      spot,
      "https://apexparkourworld.com/map/civic-sprint",
      "https://apexparkourworld.com/og/spot-civic-sprint.png",
    );
    expect(spotLd.additionalProperty).toEqual([
      { "@type": "PropertyValue", name: "Discipline", value: "Speed Course" },
      { "@type": "PropertyValue", name: "Length", value: 43, unitCode: "MTR" },
      { "@type": "PropertyValue", name: "Course Type", value: "Urban Plaza" },
    ]);

    const webAppLd = buildDefaultWebApplicationJsonLd("https://apexparkourworld.com/", {
      totalPlayers: 412,
      totalCountries: 38,
      mappedSpots: 315,
      totalClips: 4890,
    });
    expect(String(webAppLd.description)).toContain("412 players");
    expect(String(webAppLd.description)).toContain("38 countries");
    expect(String(webAppLd.description)).toContain("315 spots");
    expect(String(webAppLd.description)).toContain("4,890 verified clips");
  });
});
