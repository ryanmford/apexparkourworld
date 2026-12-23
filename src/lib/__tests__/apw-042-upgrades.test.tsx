/** @vitest-environment happy-dom */
import fs from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetPwaReloadGuardForTests,
  bumpLazyRetryEpoch,
  canAttemptChunkErrorReload,
  flushPendingSwUpdateReload,
  getLazyRetryEpoch,
  isAutoReloadBlocked,
  registerAutoReloadBusyCheck,
  requestSafeSwUpdateReload,
  setSubmitSessionReloadLock,
} from "../pwa-reload-guard";
import { injectMetaTags, syncClientJsonLd } from "../apw-meta";
import { useModalHistoryEntry } from "../../hooks/useModalBehavior";
import { PersonAutocompleteInput } from "../../components/common/submit/PersonAutocompleteInput";
import {
  classifyTickerDragStep,
  computePointerFlickVelocity,
  scrubMarqueeOffsetPx,
  wrapMarqueeOffsetPx,
} from "../../components/common/APWLiveTicker";
import { STREET_SCALE_MIN_ZOOM } from "../../components/views/map/MapCanvas";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REPO_ROOT = path.resolve(__dirname, "../../..");

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === ".git" ||
      entry.name === ".cache"
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (/\.(?:ts|tsx|js|mjs|css|html)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("APW-042 cross-app upgrades & bug fixes", () => {
  afterEach(() => {
    __resetPwaReloadGuardForTests();
    document.body.innerHTML = "";
    document.head.innerHTML = "";
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("defers SW reloads while submit session or modal busy checks are active and blocks offline chunk reload loops", () => {
    const reloadSpy = vi.fn();
    setSubmitSessionReloadLock(true);
    expect(isAutoReloadBlocked()).toBe(true);

    expect(requestSafeSwUpdateReload(reloadSpy)).toBe(false);
    expect(reloadSpy).not.toHaveBeenCalled();

    // Register an active modal busy check, then unlock submit session: still deferred until modal closes
    const unregisterModal = registerAutoReloadBusyCheck(() => true);
    setSubmitSessionReloadLock(false);
    expect(flushPendingSwUpdateReload()).toBe(false);
    expect(reloadSpy).not.toHaveBeenCalled();

    unregisterModal();
    expect(flushPendingSwUpdateReload()).toBe(true);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Offline chunk errors must never trigger white-screen reload loops
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: false,
    });
    expect(canAttemptChunkErrorReload(100_000)).toBe(false);

    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
    expect(canAttemptChunkErrorReload(100_000)).toBe(true);
    // Immediate repeat within 15s cooldown is suppressed
    expect(canAttemptChunkErrorReload(105_000)).toBe(false);
    expect(canAttemptChunkErrorReload(116_000)).toBe(true);

    const prevEpoch = getLazyRetryEpoch();
    expect(bumpLazyRetryEpoch()).toBe(prevEpoch + 1);
  });

  it("isolates kind='lightbox' history slot so Story Card over Compare Drawer preserves apwModalShell", async () => {
    const onShellClose = vi.fn();
    const onLightboxClose = vi.fn();

    function Harness({
      shellOpen,
      lightboxOpen,
    }: {
      shellOpen: boolean;
      lightboxOpen: boolean;
    }) {
      useModalHistoryEntry(shellOpen, "compare-shell", onShellClose, { kind: "shell" });
      useModalHistoryEntry(lightboxOpen, "story-lightbox", onLightboxClose, {
        kind: "lightbox",
      });
      return null;
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(<Harness shellOpen={true} lightboxOpen={false} />);
    });
    expect(window.history.state?.apwModalShell).toBe("compare-shell");
    expect(window.history.state?.apwLightboxModal).toBeUndefined();

    act(() => {
      root.render(<Harness shellOpen={true} lightboxOpen={true} />);
    });
    expect(window.history.state?.apwModalShell).toBe("compare-shell");
    expect(window.history.state?.apwLightboxModal).toBe(true);

    // Closing the lightbox must not prematurely pop or clobber compare-shell
    const backSpy = vi.spyOn(window.history, "back");
    act(() => {
      root.render(<Harness shellOpen={true} lightboxOpen={false} />);
    });
    await Promise.resolve();
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(onShellClose).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
  });

  it("binds <label htmlFor> on PersonAutocompleteInput to the non-destructive edit button instead of Clear", () => {
    const onChange = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <div>
          <label htmlFor="lead-setter-test">Lead setter</label>
          <PersonAutocompleteInput
            id="lead-setter-test"
            value="Ryan Ford"
            onChange={onChange}
            people={[
              {
                key: "ryan ford",
                name: "Ryan Ford",
                flag: "🇺🇸",
                subtitle: "12 sets",
                weight: 60,
                searchKey: "ryan ford denver usa",
              },
            ]}
            placeholder="Your name"
            ariaLabel="Lead setter"
          />
        </div>,
      );
    });

    const targetEl = document.getElementById("lead-setter-test");
    expect(targetEl).not.toBeNull();
    expect(targetEl?.getAttribute("aria-label")).toContain("Edit Lead setter");
    expect(targetEl?.getAttribute("aria-label")).not.toContain("Clear");

    // Clicking the label-targeted element enters edit mode without clearing the committed setter name
    act(() => {
      targetEl?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onChange).not.toHaveBeenCalledWith("");

    act(() => {
      root.unmount();
    });
  });

  it("preserves rich prerendered JSON-LD until full athlete hydration and injects extraHeadTags modulepreload links", () => {
    const prerenderScript = document.createElement("script");
    prerenderScript.type = "application/ld+json";
    const richJson = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Søren Hansen",
      description: "Speed LVL 42 · Foundations 24/24 Earned",
    });
    prerenderScript.textContent = richJson;
    document.head.appendChild(prerenderScript);

    // Phase-1 lean directory snapshot mount: preservePrerendered=true keeps prerendered rich JSON-LD intact
    syncClientJsonLd(
      document,
      {
        "@context": "https://schema.org",
        "@type": "Person",
        name: "Søren Hansen",
        description: "Speed LVL 42",
      },
      { preservePrerendered: true },
    );
    expect(
      document.head.querySelector('script[type="application/ld+json"]')?.textContent,
    ).toBe(richJson);

    // Phase-2 full detail hydration: preservePrerendered=false updates and marks script client-owned
    const hydratedPayload = {
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Søren Hansen",
      description: "Speed LVL 42 · Foundations 24/24 Earned · Coach L1",
    };
    syncClientJsonLd(document, hydratedPayload, { preservePrerendered: false });
    const updatedScript = document.head.querySelector('script[type="application/ld+json"]');
    expect(updatedScript?.getAttribute("data-apw-jsonld-client")).toBe("true");
    expect(updatedScript?.textContent).toContain("Coach L1");

    const html = injectMetaTags("<html><head><title>T</title></head><body></body></html>", {
      title: "Global Spot Map | APEX PARKOUR WORLD",
      description: "Spots",
      imageUrl: "https://example.com/og/map.png",
      imageAlt: "Map",
      extraHeadTags: [
        '<link rel="modulepreload" crossorigin href="/assets/MapView-abc123.js" />',
        '<link rel="modulepreload" crossorigin href="/assets/MapView-abc123.js" />',
      ],
    });
    expect(html.match(/MapView-abc123\.js/g)?.length).toBe(1);
  });

  it("computes 1:1 marquee modulo wrapping, drag classification, and split touch vs mouse flick velocities", () => {
    expect(wrapMarqueeOffsetPx(-25, 1000)).toBe(975);
    expect(wrapMarqueeOffsetPx(1040, 1000)).toBe(40);
    // Dragging right (+120px) rewinds offset; dragging left (-120px) advances offset
    expect(scrubMarqueeOffsetPx(50, 120, 1000)).toBe(930);
    expect(scrubMarqueeOffsetPx(950, -120, 1000)).toBe(70);

    expect(classifyTickerDragStep(3, 2)).toBe("pending");
    expect(classifyTickerDragStep(12, 4)).toBe("horizontal");
    expect(classifyTickerDragStep(5, 14)).toBe("vertical");

    // Touch flick caps smoothly at TOUCH_FLICK_MAX_VELOCITY_PX_PER_MS (1.65 px/ms)
    const fastTouchSamples = [
      { x: 300, t: 0 },
      { x: 180, t: 20 },
      { x: 40, t: 45 },
    ];
    const touchVx = computePointerFlickVelocity(fastTouchSamples, 50, "touch");
    expect(touchVx).toBeLessThan(0);
    expect(Math.abs(touchVx)).toBeLessThanOrEqual(1.65);

    // Mouse flick ignores <= 5px physical microswitch release recoil at the end of a fast sweep
    const mouseSamplesWithMicroRecoil = [
      { x: 400, t: 0 },
      { x: 260, t: 30 },
      { x: 140, t: 60 },
      { x: 144, t: 68 }, // +4px unclick recoil (< 8px hysteresis)
    ];
    const mouseVx = computePointerFlickVelocity(mouseSamplesWithMicroRecoil, 74, "mouse");
    expect(mouseVx).toBeLessThan(-1);
  });

  it("enforces z >= 14 street scale gate, Workbox /geocoding/ exclusion, route-scoped overscroll, and valid base64 data URIs", () => {
    expect(STREET_SCALE_MIN_ZOOM).toBe(14);

    const viteConfigSrc = fs.readFileSync(path.join(REPO_ROOT, "vite.config.ts"), "utf-8");
    expect(viteConfigSrc).toContain("injectRegister: 'auto'");
    expect(viteConfigSrc).toContain("!url.pathname.includes('/geocoding/')");
    expect(viteConfigSrc).toContain("statuses: [200]");

    const indexCssSrc = fs.readFileSync(path.join(REPO_ROOT, "src/index.css"), "utf-8");
    expect(indexCssSrc).toContain('html[data-apw-map-active="true"]');
    expect(indexCssSrc).toContain("scrollbar-width: thin;");

    // Validate any hardcoded data:image/...;base64,... literals across src/ and scripts/
    const files = [
      ...walkSourceFiles(path.join(REPO_ROOT, "src")),
      ...walkSourceFiles(path.join(REPO_ROOT, "scripts")),
    ];
    const dataUriRe = /data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=]+)/g;
    for (const file of files) {
      if (file.includes("__tests__")) continue;
      const content = fs.readFileSync(file, "utf-8");
      let match: RegExpExecArray | null;
      while ((match = dataUriRe.exec(content)) !== null) {
        const format = match[1].toLowerCase();
        const b64 = match[2];
        expect(b64.length % 4, `Base64 padding mod-4 in ${file}`).toBe(0);
        expect(/^[A-Za-z0-9+/]+={0,2}$/.test(b64), `RFC-4648 base64 in ${file}`).toBe(true);
        const buf = Buffer.from(b64, "base64");
        expect(buf.length).toBeGreaterThan(8);
        if (format === "png") {
          expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
            true,
          );
          expect(buf.includes(Buffer.from("IHDR"))).toBe(true);
          expect(buf.includes(Buffer.from("IEND"))).toBe(true);
        }
      }
    }
  });
});
