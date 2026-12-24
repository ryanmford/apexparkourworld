/** @vitest-environment happy-dom */
import fs from "node:fs";
import path from "node:path";
import { act, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  shouldPreventNativePageZoom,
  useTouchZoomPolicy,
} from "../../hooks/useTouchZoomPolicy";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { useSwipeSheet } from "../../hooks/useSwipeSheet";
import { splitPersonList } from "../apw-utils";
import { PersonAutocompleteInput } from "../../components/common/submit/PersonAutocompleteInput";
import {
  VideoPinchZoomStage,
  clampVideoZoomPan,
  clampVideoZoomScale,
  computeFocalPinchTransform,
} from "../../components/common/VideoPinchZoomStage";
import { PassportRunsTab } from "../../components/inspector/passport/PassportRunsTab";
import { APWLocationsCard } from "../../components/inspector/APWLocationsCard";
import { useSessionQueueStore } from "../../store/useSessionQueueStore";
import {
  auditSnapshotIntegrity,
  isIsoDateArtifactOceanCoords,
} from "../snapshot-integrity";
import {
  extractCoordinatesFromMapsUrl,
  parseCoordinates,
} from "../apw-compute";
import { parseAndFormatCoordinates } from "../submit-geo";
import { getDynamicMeta } from "../../../server";
import type { Athlete, ComputedAPWState } from "../../types";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REPO_ROOT = path.resolve(__dirname, "../../..");

function walkCodeFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === ".git" ||
      entry.name === ".cache" ||
      entry.name === "__tests__"
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkCodeFiles(full));
    } else if (/\.(?:ts|tsx)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function makeMockAthlete(): Athlete {
  return {
    id: "ath-1",
    slug: "soren-hansen",
    name: "Søren Hansen",
    searchKey: "soren hansen",
    gender: "men",
    flag: "🇩🇰",
    totalRuns: 10,
    level: 10,
    speedRuns: 10,
    speedLevel: 10,
    skillRuns: 0,
    skillLevel: 0,
    freeRuns: 0,
    freeLevel: 0,
    uniqueCities: 2,
    uniqueCountries: 2,
    cities: ["Copenhagen", "Denver"],
    countries: ["Denmark", "United States"],
    homeCountry: "Denmark",
    runs: [
      {
        id: "run-10",
        track: "speed",
        date: "2026-11-18",
        timestamp: Date.UTC(2026, 10, 18),
        feedOrder: 1,
        course: "Copenhagen Harbor Sprint",
        location: "Copenhagen, Denmark",
        city: "Copenhagen",
        country: "Denmark",
        flag: "🇩🇰",
        videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
      {
        id: "run-9",
        track: "speed",
        date: "2026-10-04",
        timestamp: Date.UTC(2026, 9, 4),
        feedOrder: 2,
        course: "Civic Center Walls",
        location: "Denver, United States",
        city: "Denver",
        country: "United States",
        flag: "🇺🇸",
        videoUrl: "https://www.youtube.com/watch?v=9bZkp7q19f0",
      },
    ],
    audits: [
      {
        level: 10,
        date: "2026-11-18",
        timestamp: Date.UTC(2026, 10, 18),
        track: "SPE",
        courses: [
          {
            name: "Civic Center Walls",
            date: "2026-10-04",
            flag: "🇺🇸",
            videoUrl: "https://www.youtube.com/watch?v=9bZkp7q19f0",
          },
          {
            name: "Copenhagen Harbor Sprint",
            date: "2026-11-18",
            flag: "🇩🇰",
            videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          },
        ],
      },
    ],
  };
}

describe("APW-043 cross-app upgrades, unifications & bug fixes", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.head.innerHTML = "";
    delete document.documentElement.dataset.apwMapActive;
    delete document.documentElement.dataset.apwModalLock;
    useSessionQueueStore.getState().clearQueue();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("eliminates all flex/inline-flex + truncate CSS collisions across src/ and enforces Your Pinned Profile copy", () => {
    const srcFiles = walkCodeFiles(path.join(REPO_ROOT, "src"));
    const flexTokenRe = /^(?:[a-z0-9-]+:)*(?:inline-flex|flex)$/;
    const truncateTokenRe = /^(?:[a-z0-9-]+:)*truncate$/;
    const blockOverrideTokenRe = /^(?:[a-z0-9-]+:)*(?:block|inline-block|inline)$/;
    const stringLiteralRe = /"([^"\\\n]+)"|'([^'\\\n]+)'|`([^`$\\\n]+)`/g;

    const violations: string[] = [];
    for (const file of srcFiles) {
      const rel = path.relative(REPO_ROOT, file);
      const content = fs.readFileSync(file, "utf-8");
      expect(content.toLowerCase(), `Deprecated "pinned record" copy in ${rel}`).not.toContain(
        "your pinned record",
      );

      let match: RegExpExecArray | null;
      while ((match = stringLiteralRe.exec(content)) !== null) {
        const str = match[1] ?? match[2] ?? match[3] ?? "";
        if (!str.includes("truncate") || !str.includes("flex")) continue;
        const tokens = str.trim().split(/\s+/);
        const hasFlex = tokens.some((t) => flexTokenRe.test(t));
        const hasTruncate = tokens.some((t) => truncateTokenRe.test(t));
        const hasBlockOverride = tokens.some((t) => blockOverrideTokenRe.test(t));
        if (hasFlex && hasTruncate && !hasBlockOverride) {
          violations.push(`${rel}: "${str}"`);
        }
      }
    }

    expect(violations).toEqual([]);

    const pinnedCardSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/views/home/HomePinnedCard.tsx"),
      "utf-8",
    );
    expect(pinnedCardSrc).toContain("Your Pinned Profile");
    expect(pinnedCardSrc).toContain('aria-label="Your pinned profile"');

    const indexCss = fs.readFileSync(path.join(REPO_ROOT, "src/index.css"), "utf-8");
    expect(indexCss).toContain("touch-action: manipulation;");
  });

  it("enforces the 4-zone touch & viewport-zoom policy across chrome, /map globe, allow-zoom lists, and modal locks", () => {
    const chromeHeader = document.createElement("header");
    chromeHeader.setAttribute("data-apw-no-page-zoom", "true");
    const chromeBtn = document.createElement("button");
    chromeHeader.appendChild(chromeBtn);

    const homeArticle = document.createElement("main");
    const homeParagraph = document.createElement("p");
    homeArticle.appendChild(homeParagraph);

    const mapListScroller = document.createElement("div");
    mapListScroller.setAttribute("data-apw-allow-page-zoom", "true");
    const mapListRow = document.createElement("div");
    mapListScroller.appendChild(mapListRow);

    document.body.append(chromeHeader, homeArticle, mapListScroller);

    // 1. Default reading route (Home / Rankings / HOF): chrome blocked, body allowed
    expect(shouldPreventNativePageZoom(chromeBtn, document)).toBe(true);
    expect(shouldPreventNativePageZoom(homeParagraph, document)).toBe(false);

    // 2. Active /map route: Mapbox canvas/page zoom blocked, but [data-apw-allow-page-zoom] list/sheet body allowed
    document.documentElement.setAttribute("data-apw-map-active", "true");
    expect(shouldPreventNativePageZoom(homeParagraph, document)).toBe(true);
    expect(shouldPreventNativePageZoom(mapListRow, document)).toBe(false);
    expect(shouldPreventNativePageZoom(chromeBtn, document)).toBe(true);

    // 3. Opening a reading modal over /map sets data-apw-modal-lock="true", restoring WCAG page zoom inside modal content
    function PolicyAndModalHost({ modalOpen }: { modalOpen: boolean }) {
      useTouchZoomPolicy();
      useModalBehavior(modalOpen, () => {});
      return null;
    }
    const mountEl = document.createElement("div");
    document.body.appendChild(mountEl);
    const root = createRoot(mountEl);

    act(() => {
      root.render(<PolicyAndModalHost modalOpen={true} />);
    });
    expect(document.documentElement.dataset.apwModalLock).toBe("true");
    expect(shouldPreventNativePageZoom(homeParagraph, document)).toBe(false);
    // Chrome / no-page-zoom targets remain protected even while modal lock is active
    expect(shouldPreventNativePageZoom(chromeBtn, document)).toBe(true);

    act(() => {
      root.render(<PolicyAndModalHost modalOpen={false} />);
    });
    expect(document.documentElement.dataset.apwModalLock).toBeUndefined();

    // 4. Mounted useTouchZoomPolicy cancels Safari gesturestart/gesturechange only on guarded targets
    delete document.documentElement.dataset.apwMapActive;

    const guardedGesture = new Event("gesturestart", { bubbles: true, cancelable: true });
    chromeBtn.dispatchEvent(guardedGesture);
    expect(guardedGesture.defaultPrevented).toBe(true);

    const readingGesture = new Event("gesturechange", { bubbles: true, cancelable: true });
    homeParagraph.dispatchEvent(readingGesture);
    expect(readingGesture.defaultPrevented).toBe(false);

    act(() => {
      root.unmount();
    });
  });

  it("snaps mobile bottom sheet back to rest and invokes onDismiss confirmation when preventDismiss is true", () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 390,
    });

    const onDismiss = vi.fn();

    function SheetHarness() {
      const panelRef = useRef<HTMLDivElement>(null);
      const handlers = useSwipeSheet({
        panelRef,
        enabled: true,
        preventDismiss: true,
        handleOnly: true,
        dismissDistancePx: 100,
        onDismiss,
      });
      return (
        <div ref={panelRef} data-testid="sheet-panel" {...handlers}>
          <div data-swipe-handle="true" data-testid="sheet-handle">
            Drag Handle
          </div>
        </div>
      );
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<SheetHarness />);
    });

    const panel = container.querySelector('[data-testid="sheet-panel"]') as HTMLDivElement;
    const handle = container.querySelector('[data-testid="sheet-handle"]') as HTMLDivElement;
    expect(panel).not.toBeNull();
    expect(handle).not.toBeNull();

    const makePointerEvent = (type: string, clientY: number) => {
      const ev = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        clientX: 140,
        clientY,
      });
      return ev;
    };

    act(() => {
      handle.dispatchEvent(makePointerEvent("pointerdown", 100));
      handle.dispatchEvent(makePointerEvent("pointermove", 125));
      handle.dispatchEvent(makePointerEvent("pointermove", 260));
    });
    expect(panel.style.transform).toContain("160.0px");

    act(() => {
      handle.dispatchEvent(makePointerEvent("pointerup", 260));
    });

    // Must snap back to 0 (never slide off-screen to >=260px) while still firing onDismiss to open inline confirmation
    expect(["translate3d(0, 0, 0)", ""]).toContain(panel.style.transform);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: originalInnerWidth,
    });
  });

  it("splits multi-setter lists across &, /, +, ;, |, newlines, and 'and' on paste and live typing", () => {
    expect(
      splitPersonList(
        "Ryan Ford & Taylor Carpenter / Maya Pace + Alex Chen; Rylan Demo | Sam Lee and Jordan K",
      ),
    ).toEqual([
      "Ryan Ford",
      "Taylor Carpenter",
      "Maya Pace",
      "Alex Chen",
      "Rylan Demo",
      "Sam Lee",
      "Jordan K",
    ]);

    const people = [
      {
        key: "ryan ford",
        name: "Ryan Ford",
        flag: "🇺🇸",
        subtitle: "14 sets",
        weight: 50,
        searchKey: "ryan ford denver",
      },
      {
        key: "taylor carpenter",
        name: "Taylor Carpenter",
        flag: "🇺🇸",
        subtitle: "9 sets",
        weight: 40,
        searchKey: "taylor carpenter denver",
      },
    ];

    let latestValue = "";
    function MultiSetterHarness() {
      const [val, setVal] = useState("");
      return (
        <PersonAutocompleteInput
          id="assist-setters-test"
          multi
          value={val}
          onChange={(next) => {
            latestValue = next;
            setVal(next);
          }}
          people={people}
          placeholder="co-setter names..."
          ariaLabel="Assist setters"
        />
      );
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<MultiSetterHarness />);
    });

    const input = container.querySelector("#assist-setters-test") as HTMLInputElement;
    expect(input).not.toBeNull();

    // Focus and paste "ryan ford & taylor carpenter" -> canonicalized & committed immediately
    act(() => {
      input.focus();
      const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(pasteEvent, "clipboardData", {
        value: {
          getData: (type: string) =>
            type === "text" ? "ryan ford & taylor carpenter" : "",
        },
      });
      input.dispatchEvent(pasteEvent);
    });
    expect(latestValue).toBe("Ryan Ford, Taylor Carpenter");
    expect(
      container.querySelector('[aria-label="Remove Ryan Ford from Assist setters"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[aria-label="Remove Taylor Carpenter from Assist setters"]'),
    ).not.toBeNull();

    // Typing a delimiter ("Maya Pace / ") commits Maya Pace and leaves draft empty
    const nativeValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    act(() => {
      nativeValueSetter?.call(input, "Maya Pace / ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(latestValue).toBe("Ryan Ford, Taylor Carpenter, Maya Pace");
    expect(input.value).toBe("");

    act(() => {
      root.unmount();
    });
  });

  it("computes focal-point 1x-4x video zoom math accurately and renders 44px monochrome reset control + 0 shortcut", () => {
    expect(clampVideoZoomScale(0.3)).toBe(1);
    expect(clampVideoZoomScale(6.5)).toBe(4);
    expect(clampVideoZoomScale(Number.NaN)).toBe(1);

    expect(clampVideoZoomPan(120, -90, 1, 400, 225)).toEqual({ panX: 0, panY: 0 });
    expect(clampVideoZoomPan(500, -500, 2, 400, 225)).toEqual({
      panX: 200,
      panY: -112.5,
    });

    // Zooming 1x -> 2x around (+50, -20) keeps that exact video pixel pinned under the focal point
    const focal = computeFocalPinchTransform({
      prevScale: 1,
      prevPanX: 0,
      prevPanY: 0,
      nextScale: 2,
      focalOffsetX: 50,
      focalOffsetY: -20,
      stageWidth: 400,
      stageHeight: 225,
    });
    expect(focal).toEqual({ scale: 2, panX: -50, panY: 20 });

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <VideoPinchZoomStage resetKey="clip-a">
          <video src="https://example.com/proof.mp4" />
        </VideoPinchZoomStage>,
      );
    });

    const stage = container.querySelector('[data-apw-no-page-zoom="true"]') as HTMLDivElement;
    expect(stage).not.toBeNull();
    vi.spyOn(stage, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 400,
      bottom: 225,
      width: 400,
      height: 225,
      toJSON: () => ({}),
    });

    // At 1x, no reset button is shown
    expect(container.querySelector("button")).toBeNull();

    // Trackpad pinch-zoom in (ctrlKey + negative deltaY; explicitly define properties for happy-dom Event parity)
    act(() => {
      const wheelEv = new Event("wheel", { bubbles: true, cancelable: true });
      Object.assign(wheelEv, {
        ctrlKey: true,
        deltaX: 0,
        deltaY: -80,
        clientX: 200,
        clientY: 112.5,
      });
      stage.dispatchEvent(wheelEv);
    });

    const resetBtn = container.querySelector(
      'button[aria-label*="video zoom"]',
    ) as HTMLButtonElement | null;
    expect(resetBtn).not.toBeNull();
    expect(resetBtn?.className).toContain("min-w-[44px]");
    expect(resetBtn?.className).toContain("min-h-[44px]");

    // Pressing `0` resets zoom back to 1x and removes the badge
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true }));
    });
    expect(container.querySelector('button[aria-label*="video zoom"]')).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it("renders PassportRunsTab 16:9 Featured Clip stage, APWLocationsCard 2-col country grid, and SessionQueue activeFieldStopId", () => {
    const athlete = makeMockAthlete();
    const onOpenVideo = vi.fn();

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <div>
          <PassportRunsTab
            athlete={athlete}
            detailsPending={false}
            runTrackFilter="all"
            runQuery=""
            proofOnly={false}
            visibleRunsCount={60}
            onTrackFilterChange={() => {}}
            onRunQueryChange={() => {}}
            onToggleProofOnly={() => {}}
            onShowMore={() => {}}
            onOpenVideo={onOpenVideo}
          />
          <APWLocationsCard
            athleteSlug={athlete.slug}
            runs={athlete.runs}
            countries={athlete.countries}
            cities={athlete.cities}
            homeCountry={athlete.homeCountry}
            hasRuns
            onInspectLocation={() => {}}
          />
        </div>,
      );
    });

    const stagePlayBtn = container.querySelector(
      'button[aria-label="Play Søren Hansen — Copenhagen Harbor Sprint"]',
    ) as HTMLButtonElement | null;
    expect(stagePlayBtn).not.toBeNull();
    expect(stagePlayBtn?.textContent).toContain("Level 10 Milestone");
    expect(stagePlayBtn?.textContent).toContain("1 / 2 clips");

    act(() => {
      stagePlayBtn?.click();
    });
    expect(onOpenVideo).toHaveBeenCalledTimes(1);
    expect(onOpenVideo.mock.calls[0]?.[0]).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(onOpenVideo.mock.calls[0]?.[2]?.playlist).toHaveLength(2);

    // APWLocationsCard renders a 2-column country grid for multi-country athletes
    const countryGroup = container.querySelector(
      '[role="group"][aria-label="Filter logged cities by country"]',
    );
    expect(countryGroup?.className).toContain("grid-cols-2");

    // Narrowing runQuery hides the 16:9 Featured Clip showcase stage so filtered results stay top-of-card
    act(() => {
      root.render(
        <PassportRunsTab
          athlete={athlete}
          detailsPending={false}
          runTrackFilter="all"
          runQuery="denver"
          proofOnly={false}
          visibleRunsCount={60}
          onTrackFilterChange={() => {}}
          onRunQueryChange={() => {}}
          onToggleProofOnly={() => {}}
          onShowMore={() => {}}
          onOpenVideo={onOpenVideo}
        />,
      );
    });
    expect(
      container.querySelector('button[aria-label="Play Søren Hansen — Copenhagen Harbor Sprint"]'),
    ).toBeNull();

    // SessionQueueStore activeFieldStopId selection + auto-pruning on stop removal / Field Mode exit
    const store = useSessionQueueStore.getState();
    store.setSpotIds(["spot-1", "spot-2", "spot-3"]);
    store.setFieldMode(true);
    store.setActiveFieldStopId("spot-3");
    expect(useSessionQueueStore.getState().activeFieldStopId).toBe("spot-3");

    // Unknown IDs reset cleanly to null
    store.setActiveFieldStopId("non-existent");
    expect(useSessionQueueStore.getState().activeFieldStopId).toBeNull();

    store.setActiveFieldStopId("spot-2");
    store.removeSpot("spot-2");
    expect(useSessionQueueStore.getState().activeFieldStopId).toBeNull();

    store.setActiveFieldStopId("spot-1");
    store.setFieldMode(false);
    expect(useSessionQueueStore.getState().activeFieldStopId).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it("rejects QuickTime ISO-8601 (-MM, -DD) ocean coordinates across all 3 layers and preserves cold-boot route OG views", () => {
    // QuickTime creationdate "2025-12-23" -> (-12, -23) in open South Atlantic Ocean
    expect(isIsoDateArtifactOceanCoords(-12, -23)).toBe(true);
    expect(isIsoDateArtifactOceanCoords(-1, -31)).toBe(true);
    expect(parseCoordinates("-12, -23")).toBeNull();
    expect(extractCoordinatesFromMapsUrl("https://www.google.com/maps?q=-12,-23")).toBeNull();
    expect(parseAndFormatCoordinates("-12, -23")).toBeNull();

    // Legitimate decimal coordinates (Lima, Ascension Island, Denver) remain valid
    expect(isIsoDateArtifactOceanCoords(-12.0464, -77.0428)).toBe(false);
    expect(isIsoDateArtifactOceanCoords(-7.9467, -14.3559)).toBe(false);
    expect(parseCoordinates("-12.0464, -77.0428")).toEqual({
      lat: -12.0464,
      lng: -77.0428,
    });
    expect(parseAndFormatCoordinates("-7.9467, -14.3559")?.formatted).toBe(
      "-7.946700, -14.355900",
    );

    // Snapshot integrity gate rejects a spot carrying (-12, -23)
    const athlete = makeMockAthlete();
    const badState: ComputedAPWState = {
      players: [athlete],
      setters: [athlete],
      coaches: [],
      allAthletes: [athlete],
      spots: [
        {
          id: "bad-ocean-spot",
          slug: "bad-ocean-spot",
          track: "skill",
          name: "Ghost Ocean Spot",
          city: "Denver",
          country: "United States",
          flag: "🇺🇸",
          lat: -12,
          lng: -23,
          leadSlugs: [athlete.slug],
          assistSlugs: [],
          leadNames: [athlete.name],
          assistNames: [],
        },
      ],
      unmappedCourses: [],
      recentEvents: [],
      kpiStats: {
        totalPlayers: 1,
        totalSetters: 1,
        totalCoaches: 0,
        totalRuns: 10,
        totalClips: 10,
        totalSpeedRuns: 10,
        totalSkillRuns: 0,
        totalFreeRuns: 0,
        totalCountries: 2,
        totalCities: 2,
        totalSpots: 1,
        mappedSpots: 1,
        totalFoundationsEarned: 0,
        totalEtherAthletes: 0,
        totalVideoProofs: 2,
        runsTrend: [],
        playersTrend: [],
        countriesTrend: [],
        coachesTrend: [],
      },
      generatedAt: Date.now(),
    };
    const report = auditSnapshotIntegrity(badState);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes("bad-ocean-spot"))).toBe(true);

    // Cold-boot Express SSR (`cache === null`) preserves route-specific view=... OG images
    expect(getDynamicMeta("/map", null).imagePath).toContain("view=map");
    expect(getDynamicMeta("/setters", null).imagePath).toContain("view=setters");
    expect(getDynamicMeta("/coaches", null).imagePath).toContain("view=coaches");
    expect(getDynamicMeta("/hof", null).imagePath).toContain("view=hof");
    expect(getDynamicMeta("/players", null).imagePath).toContain("view=players");
    expect(getDynamicMeta("/submit", null).imagePath).toContain("view=submit");
    expect(getDynamicMeta("/", null).imagePath).not.toContain("view=");
  });
});
