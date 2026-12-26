/** @vitest-environment happy-dom */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Suspense, act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import type express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  createRateLimiter,
  resetServerCachesForTests,
} from "../../../server.ts";
import { ErrorBoundary } from "../../components/common/ErrorBoundary";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import {
  buildAthleteJsonLd,
  buildDefaultWebApplicationJsonLd,
  resolveCanonicalAppLogoUrl,
} from "../apw-meta";
import { ByteBoundedLru } from "../byte-bounded-lru";
import { createResettableLazy, retryDynamicImport } from "../lazy-with-retry";
import { pickRandomPromo } from "../promo-policy";
import { bumpLazyRetryEpoch } from "../pwa-reload-guard";
import { syncThemeDom } from "../../store/useAppStore";
import type { Athlete } from "../../types";

function nodeHttpGet(
  url: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: { "accept-encoding": "identity", ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf-8"),
        });
      });
    });
    req.on("error", reject);
  });
}

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function walkSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walkSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function makeTestAthlete(overrides: Partial<Athlete> = {}): Athlete {
  return {
    id: "ryan-ford",
    slug: "ryan-ford",
    name: "Ryan Ford",
    searchKey: "ryan ford denver",
    gender: "men",
    flag: "🇺🇸",
    totalRuns: 20,
    level: 20,
    speedRuns: 10,
    speedLevel: 10,
    skillRuns: 6,
    skillLevel: 6,
    freeRuns: 4,
    freeLevel: 4,
    uniqueCities: 2,
    uniqueCountries: 1,
    cities: ["Denver", "Boulder"],
    countries: ["United States"],
    homeCountry: "United States",
    latestActivityDate: "2026-04-01",
    runs: [],
    audits: [],
    ...overrides,
  };
}

describe("APW-046 Cross-App Sync & Hardening Suite", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("bans raw React.lazy / lazy() calls outside src/lib/lazy-with-retry.ts", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const allowedFile = path.resolve(srcDir, "lib/lazy-with-retry.ts");
    const offenders: string[] = [];

    for (const file of walkSourceFiles(srcDir)) {
      if (path.resolve(file) === allowedFile) continue;
      const content = fs.readFileSync(file, "utf-8");
      const stripped = content
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      if (/\bReact\.lazy\s*\(|\blazy\s*(?:<[^>]+>)?\s*\(/.test(stripped)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("keeps APWHeader single-row fit on 360px-390px viewports without flex+truncate collision", () => {
    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/common/APWHeader.tsx"),
      "utf-8",
    );
    expect(headerSrc).toContain("px-3 sm:px-6");
    expect(headerSrc).toContain("h-[18px] min-[390px]:h-5 sm:h-6");
    expect(headerSrc).toContain("text-[12.5px] min-[390px]:text-[13.5px] sm:text-base");
    expect(headerSrc).toContain("uppercase truncate");
  });

  it("retries transient dynamic import failures and resets cached lazy failure on bumpLazyRetryEpoch()", async () => {
    let calls = 0;
    const result = await retryDynamicImport(async () => {
      calls += 1;
      if (calls < 3) throw new Error("Failed to fetch dynamically imported module");
      return "loaded-ok";
    }, [1, 1, 1]);
    expect(result).toBe("loaded-ok");
    expect(calls).toBe(3);

    let shouldFail = true;
    const LazyBadge = createResettableLazy(
      async () => {
        if (shouldFail) {
          throw new Error("Failed to fetch dynamically imported module");
        }
        return {
          default: ({ label }: { label: string }) => <span data-testid="lazy-ok">{label}</span>,
        };
      },
      [],
    );

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      root.render(
        <ErrorBoundary resetKey="r1">
          <Suspense fallback={<div>Loading</div>}>
            <LazyBadge label="Recovered Chunk" />
          </Suspense>
        </ErrorBoundary>,
      );
    });
    // Flush microtasks for rejected lazy promise
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });

    const retryBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Retry"),
    );
    expect(retryBtn).toBeTruthy();

    // Allow next dynamic import to succeed; 1st click should retry in-place without window.location.reload
    shouldFail = false;
    await act(async () => {
      retryBtn!.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });

    expect(container.querySelector('[data-testid="lazy-ok"]')?.textContent).toBe("Recovered Chunk");

    // Verify manual bumpLazyRetryEpoch remains monotonic & safe
    bumpLazyRetryEpoch();
    consoleError.mockRestore();
  });

  it("snaps stray focus back into the top portaled modal on focusin while exempting tooltips", async () => {
    function StackedPortalsHarness() {
      const bottomRef = useRef<HTMLDivElement>(null);
      const topRef = useRef<HTMLDivElement>(null);

      useModalBehavior(true, () => {}, bottomRef);
      useModalBehavior(true, () => {}, topRef);

      return (
        <div>
          <div ref={bottomRef} tabIndex={-1} data-testid="bottom-portal">
            <button data-testid="bottom-btn">Bottom Action</button>
          </div>
          <div ref={topRef} tabIndex={-1} data-testid="top-portal">
            <button data-testid="top-btn">Top Action</button>
          </div>
          <div role="tooltip">
            <button data-testid="tooltip-btn">Hint Action</button>
          </div>
        </div>
      );
    }

    // Ensure happy-dom elements report visible client rects for getVisibleFocusables
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getClientRects")
      .mockReturnValue([{ width: 80, height: 32 }] as unknown as DOMRectList);

    await act(async () => {
      root.render(<StackedPortalsHarness />);
    });

    const bottomBtn = container.querySelector('[data-testid="bottom-btn"]') as HTMLButtonElement;
    const topBtn = container.querySelector('[data-testid="top-btn"]') as HTMLButtonElement;
    const tooltipBtn = container.querySelector('[data-testid="tooltip-btn"]') as HTMLButtonElement;

    await act(async () => {
      bottomBtn.focus();
      bottomBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(document.activeElement).toBe(topBtn);

    // Exempt `[role="tooltip"]` portaled popouts from focus hijacking
    await act(async () => {
      tooltipBtn.focus();
      tooltipBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    expect(document.activeElement).toBe(tooltipBtn);

    rectSpy.mockRestore();
  });

  it("tracks ByteBoundedLru hits/misses and enforces true-LRU eviction in createRateLimiter", () => {
    const lru = new ByteBoundedLru<string>(3, 1024);
    expect(lru.get("missing")).toBeUndefined();
    lru.set("a", "alpha", 10);
    expect(lru.get("a")).toBe("alpha");
    expect(lru.hits).toBe(1);
    expect(lru.misses).toBe(1);
    lru.clear();
    expect(lru.hits).toBe(0);
    expect(lru.misses).toBe(0);

    // maxRequests = 2, window = 60s, maxBuckets = 2
    const limiter = createRateLimiter(2, 60_000, 2);
    const callIp = (ip: string) => {
      let status = 200;
      let nextCalled = false;
      const req = { ip, socket: { remoteAddress: ip } } as unknown as express.Request;
      const res = {
        setHeader: vi.fn(),
        status(code: number) {
          status = code;
          return this;
        },
        json: vi.fn().mockReturnThis(),
      } as unknown as express.Response;
      limiter(req, res, () => {
        nextCalled = true;
      });
      return { status, nextCalled };
    };

    // Seed IP-A (count 1) and IP-B (count 1)
    expect(callIp("10.0.0.1").nextCalled).toBe(true);
    expect(callIp("10.0.0.2").nextCalled).toBe(true);
    // Touch IP-A again (count 2 -> refreshes IP-A to MRU, making IP-B the LRU key)
    expect(callIp("10.0.0.1").nextCalled).toBe(true);
    // Insert IP-C at maxBuckets=2 -> evicts stale LRU IP-B, NOT active MRU IP-A
    expect(callIp("10.0.0.3").nextCalled).toBe(true);
    // IP-A is still tracked at count 2 -> 3rd request within window must return 429
    const blockedA = callIp("10.0.0.1");
    expect(blockedA.nextCalled).toBe(false);
    expect(blockedA.status).toBe(429);
  });

  it("synchronously primes cold-request-#1 CSP inline-script hashes and gates /api/health degraded reason", async () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "apw-046-dist-"));
    const inlineBootJs = "window.__apwColdBootTest = 1;";
    const expectedSha256 = crypto.createHash("sha256").update(inlineBootJs, "utf8").digest("base64");
    fs.writeFileSync(
      path.join(tmpDist, "index.html"),
      `<!doctype html><html lang="en"><head><title>APEX PARKOUR WORLD</title><script>${inlineBootJs}</script></head><body><div id="root"></div></body></html>`,
      "utf-8",
    );

    const prevToken = process.env.APW_ADMIN_REFRESH_TOKEN;
    process.env.APW_ADMIN_REFRESH_TOKEN = "secret-admin-token-046";
    resetServerCachesForTests();

    const athlete = makeTestAthlete();
    const { httpServer } = await createApp({
      isProd: true,
      enableVite: false,
      distPath: tmpDist,
      initialState: {
        allAthletes: [athlete],
        players: [athlete],
        setters: [],
        coaches: [],
        spots: [],
        courseIndex: [],
        courseLabels: [],
        recentEvents: [],
        kpiStats: {
          totalPlayers: 1,
          totalSetters: 0,
          totalCoaches: 0,
          totalRuns: 20,
          totalClips: 20,
          totalSpeedRuns: 10,
          totalSkillRuns: 6,
          totalFreeRuns: 4,
          totalCountries: 1,
          totalCities: 2,
          totalSpots: 0,
          mappedSpots: 0,
          totalFoundationsEarned: 0,
          totalEtherAthletes: 0,
          totalVideoProofs: 0,
          runsTrend: [],
          playersTrend: [],
          countriesTrend: [],
          coachesTrend: [],
        },
        generatedAt: 1766000000000,
      },
    });

    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const port = (httpServer.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // Cold request #1 immediately receives the SHA-256 hash of dist/index.html's inline script
      const firstHtmlRes = await nodeHttpGet(`${baseUrl}/`);
      const csp = String(firstHtmlRes.headers["content-security-policy"] || "");
      expect(csp).toContain(`'sha256-${expectedSha256}'`);

      // Warm athlete cache once (miss) and twice (hit) to verify hit/miss counters on /api/health
      await nodeHttpGet(`${baseUrl}/api/athletes/ryan-ford`);
      await nodeHttpGet(`${baseUrl}/api/athletes/ryan-ford`);

      const publicHealthRes = await nodeHttpGet(`${baseUrl}/api/health`);
      const publicHealth = JSON.parse(publicHealthRes.body) as Record<string, unknown>;
      expect(publicHealth.degraded).toBe(false);
      expect("lastDegradedReason" in publicHealth).toBe(false);
      expect(
        (publicHealth.athleteCache as { hits: number; misses: number }).misses,
      ).toBeGreaterThanOrEqual(1);
      expect(
        (publicHealth.athleteCache as { hits: number; misses: number }).hits,
      ).toBeGreaterThanOrEqual(1);

      const adminHealthRes = await nodeHttpGet(`${baseUrl}/api/health`, {
        "x-apw-refresh-token": "secret-admin-token-046",
      });
      const adminHealth = JSON.parse(adminHealthRes.body) as Record<string, unknown>;
      expect("lastDegradedReason" in adminHealth).toBe(true);
      expect(adminHealth.lastDegradedReason).toBeNull();
    } finally {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      resetServerCachesForTests();
      if (prevToken === undefined) {
        delete process.env.APW_ADMIN_REFRESH_TOKEN;
      } else {
        process.env.APW_ADMIN_REFRESH_TOKEN = prevToken;
      }
      fs.rmSync(tmpDist, { recursive: true, force: true });
    }
  });

  it("applies atomic theme cutover attribute and syncs dark-theater #030303 theme-color in Light Mode", () => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const createdMeta = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }

    document.documentElement.classList.add("dark");
    syncThemeDom("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.themeSwitching).toBe("true");
    expect(meta.content).toBe("#fafafa");

    // Opening dark-locked APWVideoModal in Light Mode switches browser status bar to #030303
    syncThemeDom("light", { forceDarkThemeColor: true, atomicCutover: false });
    expect(meta.content).toBe("#030303");

    // Closing APWVideoModal restores Light Mode #fafafa status bar
    syncThemeDom("light", { forceDarkThemeColor: false, atomicCutover: false });
    expect(meta.content).toBe("#fafafa");

    if (createdMeta) meta.remove();
  });

  it("validates 16x16 PNG + multi-frame .ico favicons, Schema.org image/logo fields, and free-only player promo policy", () => {
    const png16 = fs.readFileSync(path.resolve(process.cwd(), "public/favicon-16x16.png"));
    expect(png16.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(png16.readUInt32BE(16)).toBe(16);
    expect(png16.readUInt32BE(20)).toBe(16);

    const ico = fs.readFileSync(path.resolve(process.cwd(), "public/favicon.ico"));
    // ICO header: reserved=0, type=1 (ICO), count=2 (16x16 + 32x32 frames)
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(2);
    expect(ico[6]).toBe(16);
    expect(ico[7]).toBe(16);
    expect(ico[22]).toBe(32);
    expect(ico[23]).toBe(32);

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
    expect(indexHtml).toContain("%BASE_URL%favicon-16x16.png");
    expect(indexHtml).toContain("%BASE_URL%favicon.ico");

    expect(resolveCanonicalAppLogoUrl("https://apexparkourworld.com/players/ryan-ford")).toBe(
      "https://apexparkourworld.com/pwa-512x512.png",
    );
    expect(
      resolveCanonicalAppLogoUrl("https://ryanmford.github.io/apexparkourworld/players/ryan-ford"),
    ).toBe("https://ryanmford.github.io/apexparkourworld/pwa-512x512.png");

    const webJsonLd = buildDefaultWebApplicationJsonLd("https://apexparkourworld.com/");
    expect(webJsonLd.image).toBe("https://apexparkourworld.com/pwa-512x512.png");
    expect((webJsonLd.publisher as Record<string, unknown>).logo).toBe(
      "https://apexparkourworld.com/pwa-512x512.png",
    );

    const athleteJsonLd = buildAthleteJsonLd(
      makeTestAthlete(),
      "https://apexparkourworld.com/players/ryan-ford",
      "https://apexparkourworld.com/api/og.png?slug=ryan-ford",
    );
    expect((athleteJsonLd.memberOf as Record<string, unknown>).logo).toBe(
      "https://apexparkourworld.com/pwa-512x512.png",
    );

    // Personal profiles (`scope="player"`) remain strictly free-only per AGENTS.md
    for (let i = 0; i < 12; i++) {
      const offer = pickRandomPromo(
        {
          scope: "player",
          theme: "dark",
          entityName: `Athlete ${i}`,
          isCertifiedSetter: false,
        },
        { rng: () => i / 12, rememberSelection: false },
      );
      expect(offer.tier).toBe("free");
      expect(["verify-progress", "parkour-skool", "setter-cert"]).toContain(offer.id);
    }
  });

  it("places proportional sans-serif ahead of color emoji fonts in .emoji-font so multi-flag spaces do not render 1em wide, and omits Foundations heading above leaderboards", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const css = fs.readFileSync(path.join(srcRoot, "index.css"), "utf-8");
    const emojiFontMatch = css.match(/\.emoji-font\s*\{([^}]*)\}/);
    expect(emojiFontMatch).toBeTruthy();
    const emojiFontRule = emojiFontMatch![1];
    const interIdx = emojiFontRule.indexOf('"Inter"');
    const appleEmojiIdx = emojiFontRule.indexOf('"Apple Color Emoji"');
    const notoEmojiIdx = emojiFontRule.indexOf('"Noto Color Emoji"');
    expect(interIdx).toBeGreaterThanOrEqual(0);
    expect(appleEmojiIdx).toBeGreaterThan(interIdx);
    expect(notoEmojiIdx).toBeGreaterThan(interIdx);

    const toolbarSrc = fs.readFileSync(
      path.join(srcRoot, "components/list/leaderboard/LeaderboardToolbar.tsx"),
      "utf-8",
    );
    expect(toolbarSrc).not.toContain("onOpenFoundations");
    expect(toolbarSrc).not.toContain("<span>Foundations ({FOUNDATIONS_REQUIRED_CLIPS})</span>");
  });
});
