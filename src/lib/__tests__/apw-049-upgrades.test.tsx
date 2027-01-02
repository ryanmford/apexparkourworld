/** @vitest-environment happy-dom */
import fs from "node:fs";
import path from "node:path";
import { createRef, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APWHeader } from "../../components/common/APWHeader";
import { APWGlobalSearch } from "../../components/common/APWGlobalSearch";
import { ModalChunkErrorBoundary } from "../../components/common/ModalChunkBoundary";
import { MapTopBar } from "../../components/views/map/MapTopBar";
import { computeGlobalSearchItems } from "../../components/common/search-engine";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { syncThemeDom, useAppStore } from "../../store/useAppStore";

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
  delete document.documentElement.dataset.iosPwa;
});

describe("APW-049 4-app ecosystem convergence, security, iOS/PWA & search declutter", () => {
  it("enforces papaparse >= 5.7.1 (GHSA-2m3w-6mh6-8j3w fix) and clean workspace lockfiles", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf-8")) as {
      dependencies?: Record<string, string>;
    };
    const spec = pkg.dependencies?.papaparse ?? "";
    const match = spec.match(/(\d+)\.(\d+)\.(\d+)/);
    expect(match).not.toBeNull();
    const [major, minor, patch] = [Number(match![1]), Number(match![2]), Number(match![3])];
    expect(major > 5 || (major === 5 && (minor > 7 || (minor === 7 && patch >= 1)))).toBe(true);
    expect(fs.existsSync(path.join(REPO_ROOT, "bun.lock"))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, "bun.lockb"))).toBe(false);
  });

  it("uses full 'Apex Parkour World' Home Screen title in index.html & VitePWA manifest and prunes empty public/assets", () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf-8");
    expect(indexHtml).toContain('<meta name="apple-mobile-web-app-title" content="Apex Parkour World" />');
    expect(indexHtml).toContain('<meta name="application-name" content="Apex Parkour World" />');
    expect(indexHtml).not.toContain('content="APW"');

    const viteCfg = fs.readFileSync(path.join(REPO_ROOT, "vite.config.ts"), "utf-8");
    expect(viteCfg).toContain("short_name: 'Apex Parkour World'");
    expect(viteCfg).not.toContain("short_name: 'APW'");
    expect(viteCfg).toContain("fs.rmdirSync(path.resolve(__dirname, 'public/assets'))");
  });

  it("forces dark #030303 status-bar theme-color whenever any dark-scrim modal is open in Light Mode", () => {
    const appSrc = fs.readFileSync(path.join(REPO_ROOT, "src/App.tsx"), "utf-8");
    expect(appSrc).toContain("forceDarkThemeColor: hasAnyModalOpen");
    expect(appSrc).toContain("forceDarkChrome: isDarkModalChrome");
    expect(appSrc).not.toContain("forceDarkThemeColor: Boolean(playingVideoUrl)");

    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }

    syncThemeDom("light", { forceDarkThemeColor: false });
    expect(meta.getAttribute("content")).toBe("#fafafa");

    syncThemeDom("light", { forceDarkThemeColor: true });
    expect(meta.getAttribute("content")).toBe("#030303");

    syncThemeDom("light", { forceDarkThemeColor: false });
    expect(meta.getAttribute("content")).toBe("#fafafa");
  });

  it("stamps dataset.iosPwa in iOS standalone mode and reacts live to display-mode standalone changes", () => {
    let changeHandler: ((e: MediaQueryListEvent) => void) | null = null;
    const origMatchMedia = window.matchMedia;
    const origStandaloneDescriptor = Object.getOwnPropertyDescriptor(window.navigator, "standalone");

    Object.defineProperty(window.navigator, "standalone", {
      value: true,
      configurable: true,
    });

    const Probe = () => {
      const state = usePWAInstall();
      return (
        <div
          data-testid="pwa-probe"
          data-installed={String(state.isInstalled)}
          data-installable={String(state.isInstallable)}
        />
      );
    };

    try {
      let container = mountNode(<Probe />);
      expect(document.documentElement.dataset.iosPwa).toBe("true");
      expect(container.querySelector('[data-testid="pwa-probe"]')?.getAttribute("data-installed")).toBe(
        "true",
      );

      act(() => {
        mountedRoot?.unmount();
      });
      mountedRoot = null;
      container.remove();
      mountedContainer = null;
      delete document.documentElement.dataset.iosPwa;

      Object.defineProperty(window.navigator, "standalone", {
        value: false,
        configurable: true,
      });
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: (_evt: string, cb: (e: MediaQueryListEvent) => void) => {
          changeHandler = cb;
        },
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      container = mountNode(<Probe />);
      const probeEl = container.querySelector('[data-testid="pwa-probe"]')!;
      expect(probeEl.getAttribute("data-installed")).toBe("false");

      act(() => {
        const promptEvt = Object.assign(new Event("beforeinstallprompt"), {
          prompt: async () => {},
          userChoice: Promise.resolve({ outcome: "dismissed" as const, platform: "web" }),
        });
        window.dispatchEvent(promptEvt);
      });
      expect(probeEl.getAttribute("data-installable")).toBe("true");

      expect(changeHandler).not.toBeNull();
      act(() => {
        changeHandler!({ matches: true } as MediaQueryListEvent);
      });
      expect(probeEl.getAttribute("data-installed")).toBe("true");
      expect(probeEl.getAttribute("data-installable")).toBe("false");
    } finally {
      window.matchMedia = origMatchMedia;
      if (origStandaloneDescriptor) {
        Object.defineProperty(window.navigator, "standalone", origStandaloneDescriptor);
      } else {
        delete (window.navigator as unknown as { standalone?: boolean }).standalone;
      }
    }
  });

  it("prioritizes Noto Color Emoji before Segoe UI Symbol across all font tokens and zeroes transition-delay during theme switching", () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, "src/index.css"), "utf-8");

    for (const token of ["--font-sans:", "--font-display:", "--font-mono:"]) {
      const line = css
        .split("\n")
        .find((l) => l.trim().startsWith(token));
      expect(line).toBeDefined();
      const notoIdx = line!.indexOf('"Noto Color Emoji"');
      const symbolIdx = line!.indexOf('"Segoe UI Symbol"');
      expect(notoIdx).toBeGreaterThan(-1);
      expect(symbolIdx).toBeGreaterThan(notoIdx);
    }

    expect(css).toMatch(
      /html\[data-theme-switching="true"\][\s\S]*?transition-duration:\s*0s\s*!important;[\s\S]*?transition-delay:\s*0s\s*!important;/,
    );
  });

  it("guards ModalChunkErrorBoundary dialog backdrop with data-apw-no-page-zoom", () => {
    const Boom = (): React.ReactElement => {
      throw new Error("Chunk offline");
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mountNode(
        <ModalChunkErrorBoundary modalKey="test-modal" isOpen={true} onDismiss={() => {}}>
          <Boom />
        </ModalChunkErrorBoundary>,
      );
      const dialog = document.body.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(dialog?.getAttribute("data-apw-no-page-zoom")).toBe("true");
    } finally {
      spy.mockRestore();
    }
  });

  it("renders unified 44x44 (w-11 h-11) monochrome header action squares while keeping mobile Search/Verify deferred to APWNavDock", () => {
    const pwaBtnSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/common/PWAInstallButton.tsx"),
      "utf-8",
    );
    expect(pwaBtnSrc).toContain("w-11 h-11 rounded-xl border");
    expect(pwaBtnSrc).not.toContain(">Install<");

    const container = mountNode(
      <MemoryRouter initialEntries={["/"]}>
        <APWHeader />
      </MemoryRouter>,
    );

    const searchBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Search APEX PARKOUR WORLD"]',
    );
    const verifyBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Verify progress or set a spot"]',
    );
    const themeBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Switch to "]',
    );

    expect(searchBtn).not.toBeNull();
    expect(verifyBtn).not.toBeNull();
    expect(themeBtn).not.toBeNull();

    expect(searchBtn!.className).toContain("hidden md:flex w-11 h-11");
    expect(verifyBtn!.className).toContain("hidden md:flex w-11 h-11");
    expect(themeBtn!.className).toContain("w-11 h-11");
    expect(searchBtn!.textContent).toBe("");
    expect(verifyBtn!.textContent).toBe("");
  });

  it("declutters APWGlobalSearch chrome and uses concise zero-query Quick Jump nouns", () => {
    const items = computeGlobalSearchItems({
      query: "",
      allAthletes: [],
      bySlug: {},
      spots: [],
      spotBySlug: new Map(),
      indexedSpots: [],
      indexedLocations: [],
      indexedUnmappedCourses: [],
      courseIndex: [],
      courseLabels: [],
      pinnedAthleteSlug: null,
      recentSearches: [],
      userLocation: null,
      queuedSpotCount: 3,
      handlers: {
        navigateFromSearch: () => {},
        selectAthlete: () => {},
        addRecentSearch: () => {},
        openSubmitModal: () => {},
        openFoundationsModal: () => {},
        closeSearch: () => {},
      },
    });

    const quickJumpLabels = items
      .filter((item) => item.group === "Quick Jump")
      .map((item) => [item.key, item.actionLabel]);

    expect(quickJumpLabels).toEqual([
      ["jump-session-queue", "Session (3)"],
      ["jump-map", "Map"],
      ["jump-players", "Players"],
      ["jump-foundations", "Foundations"],
      ["jump-setters", "Setters"],
      ["jump-coaches", "Coaches"],
      ["jump-hof", "HOF"],
      ["jump-verify", "Verify"],
      ["jump-set-spot", "Set a spot"],
    ]);

    useAppStore.getState().setIsSearchOpen(true);
    mountNode(
      <MemoryRouter initialEntries={["/"]}>
        <APWGlobalSearch onSelectAthlete={() => {}} />
      </MemoryRouter>,
    );

    const closeBtn = document.body.querySelector<HTMLButtonElement>('button[aria-label="Close search"]');
    expect(closeBtn).not.toBeNull();
    expect(closeBtn!.className).toContain("sm:[@media(pointer:fine)]:hidden");
    expect(document.body.textContent).not.toContain("↑↓ Navigate");
  });

  it("renders strictly-lowercase live-count 'search N spots...' placeholder on MapTopBar", () => {
    const container = mountNode(
      <MapTopBar
        topBarRef={createRef<HTMLDivElement>()}
        searchQuery=""
        onSearchChange={() => {}}
        trackFilter="all"
        onTrackChange={() => {}}
        viewMode="map"
        onViewModeChange={() => {}}
        canUseInteractiveMap={true}
        counts={{ all: 413, speed: 210, skill: 203, cleared: 0, uncleared: 413 }}
        totalSpotsCount={413}
        filteredCount={413}
        inViewCount={28}
        setterParam=""
        activeSetter={null}
        onSelectAthlete={() => {}}
        onClearSetter={() => {}}
        countryFilter="all"
        onClearCountry={() => {}}
        cityFilter="all"
        onClearCity={() => {}}
        userCoords={null}
        onClearNearMe={() => {}}
        pinnedAthlete={null}
        clearedFilter="all"
        onClearedFilterChange={() => {}}
        geoError={null}
        onDismissGeoError={() => {}}
      />,
    );

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Search spots"]');
    expect(input).not.toBeNull();
    expect(input!.placeholder).toBe("search 413 spots...");
  });
});
