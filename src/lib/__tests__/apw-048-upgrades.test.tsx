/** @vitest-environment happy-dom */
import fs from "node:fs";
import path from "node:path";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonAutocompleteInput } from "../../components/common/submit/PersonAutocompleteInput";
import { extractCoordsFromMapsUrl, type PersonSuggestion } from "../submit-geo";
import { useAppStore } from "../../store/useAppStore";

const REPO_ROOT = process.cwd();

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  useAppStore.getState().closeVideo();
});

describe("APW-048 cross-ecosystem simplifications, security & reliability guards", () => {
  it("excludes lazy Map/404/video chunks from cold Workbox precache and hardens Vite dev/build plugins", () => {
    const viteSrc = fs.readFileSync(path.join(REPO_ROOT, "vite.config.ts"), "utf-8");

    for (const pattern of [
      "**/mapbox-vendor-*.js",
      "**/mapbox-vendor-*.css",
      "**/MapView-*.js",
      "**/MapView-*.css",
      "**/map-utils-*.js",
      "**/MapListView-*.js",
      "**/video-embeds-*.js",
      "**/NotFoundView-*.js",
    ]) {
      expect(viteSrc).toContain(pattern);
    }

    expect(viteSrc).toContain("NO_WS_VITE_CLIENT_SHIM");
    expect(viteSrc).not.toContain("transport.connect(createHMRHandler(handleMessage));");
    expect(viteSrc).toContain("buildStart()");
    expect(viteSrc).toContain("'public/assets/aistudio'");
    expect(viteSrc).toContain("'bun.lock'");
  });

  it("keeps sticky APWLeaderboardTable headers solid opaque without backdrop-blur over virtualized rows", () => {
    const tableSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/list/APWLeaderboardTable.tsx"),
      "utf-8",
    );
    expect(tableSrc).not.toMatch(/backdrop-blur-/);
    expect(tableSrc).not.toContain("bg-zinc-50/95");
    expect(tableSrc).not.toContain("dark:bg-zinc-900/95");
  });

  it("enforces isSafeHttpUrl, URL deduplication, target-URL initialIndex resolution, and single-clip collapse in useAppStore.openVideo", () => {
    const store = useAppStore.getState();

    // Unsafe top-level scheme is blocked
    store.openVideo("javascript:alert(1)", "Injected");
    expect(useAppStore.getState().playingVideoUrl).toBeNull();

    // Unsafe + duplicate entries before initialIndex do not shift target clip selection
    store.openVideo("https://youtu.be/targetClip01", "Fallback Title", {
      playlist: [
        { url: "javascript:alert(1)", title: "Bad" },
        { url: "https://youtu.be/firstClip001", title: "Clip 1" },
        { url: "https://youtu.be/firstClip001", title: "Clip 1 Duplicate" },
        { url: "https://youtu.be/targetClip01", title: "Target Clip" },
      ],
      initialIndex: 3,
    });

    expect(useAppStore.getState().playingVideoUrl).toBe("https://youtu.be/targetClip01");
    expect(useAppStore.getState().playingVideoTitle).toBe("Target Clip");
    expect(useAppStore.getState().playingVideoPlaylist).toHaveLength(2);
    expect(useAppStore.getState().playingVideoIndex).toBe(1);

    // Single unique valid clip collapses playlist to [] so 1/1 Prev/Next controls never render
    store.openVideo("https://youtu.be/onlyClip0001", "Only Clip", {
      playlist: [
        { url: "https://youtu.be/onlyClip0001", title: "Only Clip A" },
        { url: "  https://youtu.be/onlyClip0001  ", title: "Only Clip B" },
      ],
      initialIndex: 0,
    });
    expect(useAppStore.getState().playingVideoUrl).toBe("https://youtu.be/onlyClip0001");
    expect(useAppStore.getState().playingVideoPlaylist).toEqual([]);
    expect(useAppStore.getState().playingVideoIndex).toBe(0);
  });

  it("locks out APWVideoModal swipe-to-dismiss while VideoPinchZoomStage is zoomed", () => {
    const videoModalSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/common/APWVideoModal.tsx"),
      "utf-8",
    );
    expect(videoModalSrc).toContain("enabled: isOpen && !isVideoZoomed");
  });

  it("restores committed single-value Lead Setter when tap-to-edit is canceled via Escape or empty blur while preserving explicit Clear", () => {
    vi.useFakeTimers();
    try {
      let latestValue = "Ryan Ford";
      const people: ReadonlyArray<PersonSuggestion> = [
        {
          key: "ryan ford",
          searchKey: "ryan ford",
          name: "Ryan Ford",
          flag: "🇺🇸",
          subtitle: "12 sets",
          weight: 12,
        },
        {
          key: "luke stones",
          searchKey: "luke stones",
          name: "Luke Stones",
          flag: "🇬🇧",
          subtitle: "9 sets",
          weight: 9,
        },
      ];

      function Harness() {
        const [val, setVal] = useState("Ryan Ford");
        return (
          <PersonAutocompleteInput
            id="lead-setter"
            value={val}
            onChange={(next) => {
              latestValue = next;
              setVal(next);
            }}
            people={people}
            placeholder="Lead setter..."
            ariaLabel="Lead setter"
          />
        );
      }

      mountedContainer = document.createElement("div");
      document.body.appendChild(mountedContainer);
      mountedRoot = createRoot(mountedContainer);

      act(() => {
        mountedRoot!.render(<Harness />);
      });

      const getEditBtn = () =>
        mountedContainer!.querySelector<HTMLButtonElement>(
          'button[aria-label="Edit Lead setter: Ryan Ford"]',
        );
      const getClearBtn = () =>
        mountedContainer!.querySelector<HTMLButtonElement>(
          'button[aria-label="Clear Lead setter"]',
        );
      const getInput = () =>
        mountedContainer!.querySelector<HTMLInputElement>('input[role="combobox"]');

      const setNativeInputValue = (el: HTMLInputElement, next: string) => {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          "value",
        )?.set;
        setter?.call(el, next);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };

      // Tap committed row -> enter edit mode, clear text, press Escape -> restores "Ryan Ford"
      expect(getEditBtn()).not.toBeNull();
      act(() => {
        getEditBtn()!.click();
      });
      expect(getInput()).not.toBeNull();
      act(() => {
        setNativeInputValue(getInput()!, "");
      });
      expect(latestValue).toBe("");
      act(() => {
        getInput()!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      expect(latestValue).toBe("Ryan Ford");
      expect(getEditBtn()).not.toBeNull();

      // Tap committed row again -> clear text, blur outside -> restores "Ryan Ford"
      act(() => {
        getEditBtn()!.click();
      });
      act(() => {
        setNativeInputValue(getInput()!, "");
      });
      expect(latestValue).toBe("");
      act(() => {
        getInput()!.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        vi.advanceTimersByTime(200);
      });
      expect(latestValue).toBe("Ryan Ford");
      expect(getEditBtn()).not.toBeNull();

      // Explicit Clear button still clears cleanly
      act(() => {
        getClearBtn()!.click();
      });
      expect(latestValue).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("walks multi-waypoint !3d!4d pins backward past trailing !3d0!4d0 placeholders and keeps 360px SpotPreviewCard fit", () => {
    const multiStopWithTrailingNullIsland =
      "https://www.google.com/maps/dir/Start/Spot/@39.7000,-105.0000,12z/data=!4m10!1m2!3d39.739236!4d-104.990251!1m2!3d0!4d0";
    const parsed = extractCoordsFromMapsUrl(multiStopWithTrailingNullIsland);
    expect(parsed).not.toBeNull();
    expect(parsed?.lat).toBeCloseTo(39.739236, 5);
    expect(parsed?.lng).toBeCloseTo(-104.990251, 5);

    const previewSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/views/map/SpotPreviewCard.tsx"),
      "utf-8",
    );
    expect(previewSrc).toContain('className="hidden min-[380px]:inline">360°</span>');
  });
});
