/** @vitest-environment happy-dom */
import fs from "node:fs";
import path from "node:path";
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APWBaseModal } from "../../components/common/APWBaseModal";
import { APWGlobalSearch } from "../../components/common/APWGlobalSearch";
import { APWOnboarding } from "../../components/common/APWOnboarding";
import { APWVideoModal } from "../../components/common/APWVideoModal";
import { ModalChunkErrorBoundary } from "../../components/common/ModalChunkBoundary";
import { PersonAutocompleteInput } from "../../components/common/submit/PersonAutocompleteInput";
import { syncThemeDom, useAppStore } from "../../store/useAppStore";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REPO_ROOT = process.cwd();

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mountNode(element: React.ReactElement): HTMLDivElement {
  mountedContainer = document.createElement("div");
  document.body.appendChild(mountedContainer);
  mountedRoot = createRoot(mountedContainer);
  act(() => {
    mountedRoot!.render(element);
  });
  return mountedContainer;
}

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
  useAppStore.getState().setIsSearchOpen(false);
  useAppStore.getState().setIsOnboardingOpen(false);
  useAppStore.getState().closeVideo();
  syncThemeDom("dark", { forceDarkThemeColor: false, atomicCutover: false });
  delete document.documentElement.dataset.iosPwa;
});

describe("APW-050 post-audit bugfixes, PWA resilience, video playback & search polish", () => {
  it("registers ModalChunkErrorBoundary on modalStack so stacked chunk errors keep focus, dismiss on Escape, and hide when closed", () => {
    const Boom = (): React.ReactElement => {
      throw new Error("Offline chunk load failed");
    };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onDismissParent = vi.fn();
    const onDismissChunk = vi.fn();

    try {
      const container = mountNode(
        <>
          <APWBaseModal isOpen={true} onClose={onDismissParent} title="Ryan Ford">
            <button type="button" data-testid="passport-btn">
              Passport Action
            </button>
          </APWBaseModal>
          <ModalChunkErrorBoundary
            modalKey="video"
            isOpen={true}
            onDismiss={onDismissChunk}
          >
            <Boom />
          </ModalChunkErrorBoundary>
        </>,
      );

      const buttons = Array.from(container.querySelectorAll("button"));
      const retryBtn = buttons.find((b) => b.textContent?.includes("Retry")) ?? null;
      expect(retryBtn).not.toBeNull();

      // Focusing Retry inside stacked ModalChunkErrorBoundary must NOT be hijacked back into APWBaseModal
      act(() => {
        retryBtn!.focus();
      });
      expect(document.activeElement).toBe(retryBtn);

      // Pressing Escape must dismiss the top chunk-error dialog, NOT the underlying APWBaseModal
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(onDismissChunk).toHaveBeenCalledTimes(1);
      expect(onDismissParent).not.toHaveBeenCalled();

      // When isOpen flips false while keepMountedWhenClosed is true, an error overlay must unmount cleanly
      act(() => {
        mountedRoot!.render(
          <ModalChunkErrorBoundary
            modalKey="global-search"
            isOpen={false}
            keepMountedWhenClosed={true}
            onDismiss={onDismissChunk}
          >
            <Boom />
          </ModalChunkErrorBoundary>,
        );
      });
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      errSpy.mockRestore();
    }
  });

  it("applies inner scroll-body spacing inside PWAInstallButton and APWOnboarding without outer panelClassName spacing collisions", () => {
    const pwaBtnSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/common/PWAInstallButton.tsx"),
      "utf-8",
    );
    const onboardingSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/common/APWOnboarding.tsx"),
      "utf-8",
    );

    expect(pwaBtnSrc).not.toContain('panelClassName="p-6 space-y-4"');
    expect(pwaBtnSrc).toContain('className="p-6 pt-3 sm:pt-6 space-y-4"');
    expect(onboardingSrc).not.toContain('panelClassName="p-6 space-y-6"');
    expect(onboardingSrc).toContain('className="p-6 pt-3 sm:pt-6 space-y-6"');

    act(() => {
      useAppStore.getState().setIsOnboardingOpen(true);
    });
    mountNode(<APWOnboarding />);
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("Step 1 of");
  });

  it("wires html[data-ios-pwa='true'] into src/index.css, stamps pre-paint in index.html, and drops obsolete Android Emoji", () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf-8");
    expect(indexHtml).toContain('document.documentElement.dataset.iosPwa = "true"');

    const css = fs.readFileSync(path.join(REPO_ROOT, "src/index.css"), "utf-8");
    expect(css).toMatch(/html\[data-ios-pwa="true"\]\s*\{\s*--pwa-top-clear:\s*10px;\s*\}/);
    expect(css).not.toContain('"Android Emoji"');
  });

  it("latches forceDarkThemeColor in syncThemeDom so unoptioned theme updates never clobber dark-modal #030303 status bar", () => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }

    syncThemeDom("light", { forceDarkThemeColor: true, atomicCutover: false });
    expect(meta.content).toBe("#030303");

    // Simulate store/cross-tab/OS syncThemeDom("light") call with omitted options while modal remains open
    syncThemeDom("light");
    expect(meta.content).toBe("#030303");

    // Closing modal releases latch back to Light Mode #fafafa
    syncThemeDom("light", { forceDarkThemeColor: false, atomicCutover: false });
    expect(meta.content).toBe("#fafafa");
  });

  it("preserves PersonAutocompleteInput edit-cancel restoration when clearing pre-filled text via inline X button", () => {
    const Harness = () => {
      const [lead, setLead] = useState("Ryan Ford");
      return (
        <PersonAutocompleteInput
          id="lead-setter-test"
          value={lead}
          onChange={setLead}
          people={[
            {
              key: "ryan ford",
              searchKey: "ryan ford",
              name: "Ryan Ford",
              flag: "🇺🇸",
              subtitle: "12 sets",
              weight: 12,
            },
            {
              key: "soren hansen",
              searchKey: "soren hansen",
              name: "Soren Hansen",
              flag: "🇩🇰",
              subtitle: "5 sets",
              weight: 5,
            },
          ]}
          placeholder="Your name"
          ariaLabel="Lead setter"
        />
      );
    };

    const container = mountNode(<Harness />);

    // 1. Click committed pill to enter edit mode
    const editBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit Lead setter: Ryan Ford"]',
    );
    expect(editBtn).not.toBeNull();
    act(() => {
      editBtn!.click();
    });

    const input = container.querySelector<HTMLInputElement>("input#lead-setter-test");
    expect(input).not.toBeNull();
    expect(input!.value).toBe("Ryan Ford");

    // 2. Click inline Clear X inside the input to browse options
    const inlineClearBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear Lead setter"]',
    );
    expect(inlineClearBtn).not.toBeNull();
    act(() => {
      inlineClearBtn!.click();
    });
    expect(input!.value).toBe("");

    // 3. Press Escape to cancel edit — must restore "Ryan Ford" committed pill
    act(() => {
      input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    const restoredPill = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit Lead setter: Ryan Ford"]',
    );
    expect(restoredPill).not.toBeNull();
  });

  it("warms 'hof' in scheduleIdleCoreChunkWarmup, caches *.tiles.mapbox.com in Workbox, and keeps disableHmrClientWsPlugin subpath-safe", () => {
    const preloadSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/lib/route-preload.ts"),
      "utf-8",
    );
    expect(preloadSrc).toContain('["passport", "search", "submit", "video", "hof"]');

    const viteCfg = fs.readFileSync(path.join(REPO_ROOT, "vite.config.ts"), "utf-8");
    expect(viteCfg).toContain("url.hostname.endsWith('.tiles.mapbox.com')");
    expect(viteCfg).toContain("reqPath.endsWith('/@vite/client')");
  });

  it("supports two-stage Escape and empty-query desktop Esc dismiss button in APWGlobalSearch", () => {
    act(() => {
      useAppStore.getState().setIsSearchOpen(true);
    });

    mountNode(
      <MemoryRouter initialEntries={["/"]}>
        <APWGlobalSearch onSelectAthlete={() => {}} />
      </MemoryRouter>,
    );

    const input = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Search Apex Parkour World"]',
    );
    expect(input).not.toBeNull();

    // Empty query shows desktop Esc dismiss badge
    expect(
      document.body.querySelector('button[aria-label="Dismiss search (Escape)"]'),
    ).not.toBeNull();

    // Type a query -> Esc badge hides so only the input's clear X shows
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    act(() => {
      nativeSetter?.call(input, "denver");
      input!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(input!.value).toBe("denver");
    expect(document.body.querySelector('button[aria-label="Dismiss search (Escape)"]')).toBeNull();

    // Stage 1 Escape: clears query while keeping modal open
    act(() => {
      input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(input!.value).toBe("");
    expect(useAppStore.getState().isSearchOpen).toBe(true);

    // Stage 2 Escape: dismisses modal when query is empty
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(useAppStore.getState().isSearchOpen).toBe(false);
  });

  it("throttles continuous playback time commits in APWVideoModal while committing exact timestamps on pause", async () => {
    act(() => {
      useAppStore.getState().openVideo("https://cdn.example.com/run.mp4", "Direct Proof");
    });

    mountNode(<APWVideoModal />);
    const videoEl = document.body.querySelector("video")!;
    expect(videoEl).not.toBeNull();

    Object.defineProperty(videoEl, "paused", { value: false, configurable: true });
    Object.defineProperty(videoEl, "currentTime", {
      value: 0.03,
      writable: true,
      configurable: true,
    });

    // Sub-80ms playback tick does not force an immediate state re-render from 0.00s
    act(() => {
      videoEl.dispatchEvent(new Event("timeupdate"));
    });
    expect(document.body.textContent).toContain("0.00s");

    // Pausing commits exact sub-frame timestamp immediately
    Object.defineProperty(videoEl, "paused", { value: true, configurable: true });
    act(() => {
      videoEl.dispatchEvent(new Event("pause"));
    });
    expect(document.body.textContent).toContain("0.03s");
  });
});
