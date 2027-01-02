// @vitest-environment happy-dom
import fs from "node:fs";
import path from "node:path";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { extractCoordinatesFromMapsUrl, parseCoordinates } from "../apw-compute";
import { extractCoordsFromMapsUrl, parseAndFormatCoordinates } from "../submit-geo";
import {
  getTopModalChrome,
  useModalBehavior,
  useTopModalChrome,
  type ModalTopChrome,
} from "../../hooks/useModalBehavior";
import { syncThemeDom } from "../../store/useAppStore";

const REPO_ROOT = path.resolve(__dirname, "../../..");

let activeRoot: Root | null = null;
let activeContainer: HTMLDivElement | null = null;

function mountNode(element: React.ReactElement): HTMLDivElement {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  activeRoot = root;
  activeContainer = container;
  return container;
}

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot?.unmount();
    });
    activeRoot = null;
  }
  if (activeContainer) {
    activeContainer.remove();
    activeContainer = null;
  }
  syncThemeDom("dark", {
    forceDarkThemeColor: false,
    forceDarkChrome: false,
    atomicCutover: false,
  });
});

describe("APW-052 — Coordinate Parser Unification, iOS 26 Safe-Area/Chrome & CI E2E Gate", () => {
  it("unifies apw-compute and submit-geo onto canonical backward !3d!4d pin walk, label stripping, sll=, DMS, and ocean-artifact rejection", () => {
    // 1. Multi-pin / directions URL with leading context pin + destination pin + trailing !3d0!4d0 placeholder
    const multiStopDirectionsUrl =
      "https://www.google.com/maps/dir/Origin/@39.7501,-105.0001,14z/data=!4m14!4m13!1m5!1m1!1s0x1!2m2!1d-105.0001!2d39.7501!3d39.7501!4d-105.0001!1m5!1m1!1s0x2!2m2!1d-104.9903!2d39.7392!3d39.7392!4d-104.9903!3d0!4d0";

    expect(extractCoordinatesFromMapsUrl(multiStopDirectionsUrl)).toEqual({
      lat: 39.7392,
      lng: -104.9903,
    });
    expect(extractCoordsFromMapsUrl(multiStopDirectionsUrl)).toEqual({
      lat: 39.7392,
      lng: -104.9903,
      formatted: "39.739200, -104.990300",
    });

    // 2. ?q=lat,lng+(Place+Label) and ?sll=lat,lng parity in both server compute & client submit
    const labeledQueryUrl = "https://maps.google.com/?q=39.7392,-104.9903+(Civic+Center+Park)";
    expect(extractCoordinatesFromMapsUrl(labeledQueryUrl)).toEqual({
      lat: 39.7392,
      lng: -104.9903,
    });
    expect(extractCoordinatesFromMapsUrl("https://maps.google.com/?sll=40.015,-105.2705")).toEqual({
      lat: 40.015,
      lng: -105.2705,
    });

    // 3. DMS & hemisphere coordinates now work in client parseAndFormatCoordinates as well as apw-compute
    const dmsClient = parseAndFormatCoordinates(`40°00'54"N 105°16'14"W`);
    const dmsServer = parseCoordinates(`40°00'54"N 105°16'14"W`);
    expect(dmsClient).not.toBeNull();
    expect(dmsServer).not.toBeNull();
    expect(dmsClient!.lat).toBeCloseTo(dmsServer!.lat, 6);
    expect(dmsClient!.lng).toBeCloseTo(dmsServer!.lng, 6);

    // 4. QuickTime ISO-8601 (-MM, -DD) South Atlantic Ocean artifacts rejected in both
    expect(extractCoordinatesFromMapsUrl("https://maps.google.com/?q=-12,-25")).toBeNull();
    expect(extractCoordsFromMapsUrl("https://maps.google.com/?q=-12,-25")).toBeNull();
  });

  it("tracks LIFO ModalTopChrome and syncs dark status-bar color-scheme + #030303 canvas only for dark-theater modals in Light Mode", () => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }

    const ModalLayer: React.FC<{ open: boolean; chrome: ModalTopChrome }> = ({ open, chrome }) => {
      useModalBehavior(open, () => {}, undefined, { topChrome: chrome });
      return null;
    };

    const Harness: React.FC<{ inspectorOpen: boolean; videoOpen: boolean }> = ({
      inspectorOpen,
      videoOpen,
    }) => {
      const top = useTopModalChrome();
      return (
        <div data-top-chrome={top ?? "none"}>
          <ModalLayer open={inspectorOpen} chrome="inspector" />
          <ModalLayer open={videoOpen} chrome="dark" />
        </div>
      );
    };

    const container = mountNode(<Harness inspectorOpen={false} videoOpen={false} />);
    expect(getTopModalChrome()).toBeNull();

    // 1. Light Mode with Inspector (PlayerPassport) open: dark #030303 theme-color meta, light colorScheme & canvas preserved
    act(() => {
      activeRoot!.render(<Harness inspectorOpen={true} videoOpen={false} />);
    });
    expect(getTopModalChrome()).toBe("inspector");
    expect(container.firstElementChild?.getAttribute("data-top-chrome")).toBe("inspector");

    syncThemeDom("light", {
      forceDarkThemeColor: true,
      forceDarkChrome: false,
      atomicCutover: false,
    });
    expect(meta.content).toBe("#030303");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(document.documentElement.style.backgroundColor).toBe("#fafafa");

    // 2. Stack APWVideoModal (topChrome: "dark") above Inspector in Light Mode:
    // flips root colorScheme + html/body background to dark/#030303 WITHOUT adding .dark class
    act(() => {
      activeRoot!.render(<Harness inspectorOpen={true} videoOpen={true} />);
    });
    expect(getTopModalChrome()).toBe("dark");
    expect(container.firstElementChild?.getAttribute("data-top-chrome")).toBe("dark");

    syncThemeDom("light", {
      forceDarkThemeColor: true,
      forceDarkChrome: true,
      atomicCutover: false,
    });
    expect(meta.content).toBe("#030303");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(document.documentElement.style.backgroundColor).toBe("#030303");
    expect(document.body.style.backgroundColor).toBe("#030303");

    // Unoptioned store/OS syncThemeDom("light") call preserves latched dark chrome while video stays open
    syncThemeDom("light");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(document.documentElement.style.backgroundColor).toBe("#030303");

    // 3. Close top video modal -> LIFO pops back to "inspector" light colorScheme while keeping #030303 scrim theme-color
    act(() => {
      activeRoot!.render(<Harness inspectorOpen={true} videoOpen={false} />);
    });
    expect(getTopModalChrome()).toBe("inspector");
    syncThemeDom("light", {
      forceDarkThemeColor: true,
      forceDarkChrome: false,
      atomicCutover: false,
    });
    expect(meta.content).toBe("#030303");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(document.documentElement.style.backgroundColor).toBe("#fafafa");
    expect(document.body.style.backgroundColor).toBe("");
  });

  it("enforces iOS 26 Dynamic Island --safe-top clearance across all modal wrappers and full-viewport 100dvh mobile APWVideoModal", () => {
    const videoSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/common/APWVideoModal.tsx"),
      "utf-8",
    );
    expect(videoSrc).toContain('topChrome: "dark"');
    expect(videoSrc).toContain("h-[100dvh] max-h-[100dvh]");
    expect(videoSrc).toContain("pt-[max(0.5rem,calc(var(--safe-top)+0.25rem))]");

    for (const relPath of [
      "src/components/common/APWModalShell.tsx",
      "src/components/common/APWBaseModal.tsx",
      "src/components/inspector/passport/StoryCardPreviewModal.tsx",
      "src/components/common/APWGlobalSearch.tsx",
      "src/components/common/ModalChunkBoundary.tsx",
    ]) {
      const src = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf-8");
      expect(src, `${relPath} must respect --safe-top`).toContain("var(--safe-top)");
    }
  });

  it("wires hardened subpath-aware E2E smoke gate into deploy.yml and warms 'compare' without pulling Mapbox SpotPinPicker onto idle sessions", () => {
    const e2eSrc = fs.readFileSync(path.join(REPO_ROOT, "scripts/e2e-smoke.mjs"), "utf-8");
    expect(e2eSrc).toContain('NO_DBUS_UNIX_ADDRESS = "unix:path=/var/empty/apw-no-dbus"');
    expect(e2eSrc).toContain("launchChromiumWithRetry");
    expect(e2eSrc).toContain("detectMountPrefix");
    expect(e2eSrc).toContain('req.method === "HEAD"');
    expect(e2eSrc).toContain("res.writeHead(206,");

    const deployYml = fs.readFileSync(
      path.join(REPO_ROOT, ".github/workflows/deploy.yml"),
      "utf-8",
    );
    expect(deployYml).toContain("node scripts/e2e-smoke.mjs");
    expect(deployYml).toContain('E2E_REQUIRE_BROWSER: "1"');

    const preloadSrc = fs.readFileSync(path.join(REPO_ROOT, "src/lib/route-preload.ts"), "utf-8");
    expect(preloadSrc).toContain('"compare"');
    expect(preloadSrc).not.toContain("SpotPinPicker.tsx");
    expect(preloadSrc).not.toContain("submit/SpotPinPicker");
  });
});
