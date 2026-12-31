/** @vitest-environment happy-dom */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import express from "express";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCompressedStaticMiddleware,
  isTrustedHost,
  resolveTrustedRequestOrigin,
} from "../../../server";
import { CountUp, __resetCountUpCacheForTests } from "../../components/common/CountUp";
import {
  InlineChunkErrorBoundary,
  ModalChunkErrorBoundary,
} from "../../components/common/ModalChunkBoundary";
import { usePWAInstall } from "../../hooks/usePWAInstall";
import { computeAPWState } from "../apw-compute";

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
  __resetCountUpCacheForTests();
  delete document.documentElement.dataset.iosPwa;
  vi.restoreAllMocks();
});

describe("APW-051 4-app security, offline PWA resilience, performance & search convergence", () => {
  it("protects offline PWA caches in index.html boot watchdog and splits lazy SpotPinPicker out of APWSubmitModal", () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf-8");
    expect(indexHtml).toContain("window.navigator.onLine === false");
    expect(indexHtml).toContain("triggerBootRecovery(false)");
    expect(indexHtml).toContain("onBootScriptError");

    const submitSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src/components/common/APWSubmitModal.tsx"),
      "utf-8",
    );
    expect(submitSrc).toContain('import("./submit/SpotPinPicker")');
    expect(submitSrc).toContain("createResettableLazy(loadSpotPinPicker)");
    expect(submitSrc).toContain("<InlineChunkErrorBoundary");

    const viteSrc = fs.readFileSync(path.join(REPO_ROOT, "vite.config.ts"), "utf-8");
    expect(viteSrc).toContain("'**/SpotPinPicker-*.js'");
  });

  it("clears consumed single-use BeforeInstallPromptEvent in finally even when dismissed or rejected", async () => {
    const stateRef: { current: ReturnType<typeof usePWAInstall> | null } = { current: null };
    const Harness: React.FC = () => {
      stateRef.current = usePWAInstall();
      return null;
    };

    mountNode(<Harness />);
    expect(stateRef.current?.isInstallable).toBe(false);

    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const dismissedEvent = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
    };
    dismissedEvent.prompt = promptSpy;
    dismissedEvent.userChoice = Promise.resolve({ outcome: "dismissed", platform: "web" });

    act(() => {
      window.dispatchEvent(dismissedEvent);
    });
    expect(stateRef.current?.isInstallable).toBe(true);

    let result = true;
    await act(async () => {
      result = await stateRef.current!.install();
    });
    expect(result).toBe(false);
    expect(promptSpy).toHaveBeenCalledTimes(1);
    // Single-use prompt must be cleared on dismiss so a second click falls back cleanly instead of throwing
    expect(stateRef.current?.isInstallable).toBe(false);
  });

  it("invalidates mutable root static files (sw.js) in createCompressedStaticMiddleware when mtime/size changes", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apw-static-cache-"));
    const swPath = path.join(tmpDir, "sw.js");
    const v1Body = `// sw-version-1\n${"const CACHE = 'v1';\n".repeat(40)}`;
    const v2Body = `// sw-version-2-updated\n${"const CACHE = 'v2-fresh';\n".repeat(45)}`;
    fs.writeFileSync(swPath, v1Body, "utf-8");

    const app = express();
    app.use(createCompressedStaticMiddleware(tmpDir));

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;

      const fetchSw = () =>
        new Promise<{ text: string; etag?: string; cc?: string }>((resolve, reject) => {
          const req = http.get(
            {
              hostname: "127.0.0.1",
              port,
              path: "/sw.js",
              headers: { "accept-encoding": "gzip" },
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on("data", (c: Buffer) => chunks.push(c));
              res.on("end", () => {
                const buf = Buffer.concat(chunks);
                const encoding = res.headers["content-encoding"];
                const text =
                  encoding === "gzip"
                    ? zlib.gunzipSync(buf).toString("utf-8")
                    : buf.toString("utf-8");
                resolve({
                  text,
                  etag: String(res.headers.etag || ""),
                  cc: String(res.headers["cache-control"] || ""),
                });
              });
            },
          );
          req.on("error", reject);
        });

      const first = await fetchSw();
      expect(first.text).toContain("sw-version-1");
      expect(first.cc).toContain("no-store");

      const bumpedTime = new Date(Date.now() + 5_000);
      fs.writeFileSync(swPath, v2Body, "utf-8");
      fs.utimesSync(swPath, bumpedTime, bumpedTime);

      const second = await fetchSw();
      expect(second.text).toContain("sw-version-2-updated");
      expect(second.etag).not.toBe(first.etag);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("scopes isTrustedHost managed subdomains and prevents X-Forwarded-Host spoofing in resolveTrustedRequestOrigin", () => {
    const prevAppUrl = process.env.APP_URL;
    const prevSiteHost = process.env.SITE_HOST;
    delete process.env.APP_URL;
    delete process.env.SITE_HOST;
    try {
      expect(isTrustedHost("apexparkourworld.com")).toBe(true);
      expect(isTrustedHost("www.apexparkourworld.com")).toBe(true);
      expect(
        isTrustedHost("ais-dev-nssrpedgdqukx2ksqdse52-67113201427.us-west2.run.app"),
      ).toBe(true);
      expect(
        isTrustedHost("ais-pre-nssrpedgdqukx2ksqdse52-67113201427.us-west2.run.app"),
      ).toBe(true);
      expect(isTrustedHost("apw-prod-123.us-central1.run.app")).toBe(true);
      expect(isTrustedHost("apexparkourworld.onrender.com")).toBe(true);

      // Arbitrary third-party Cloud Run / Render tenants must NOT be trusted
      expect(isTrustedHost("evil-attacker-123.us-west2.run.app")).toBe(false);
      expect(isTrustedHost("phishing-clone.onrender.com")).toBe(false);

      const makeReq = (headers: Record<string, string>, protocol = "https") =>
        ({
          protocol,
          get: (name: string) => headers[name.toLowerCase()],
        }) as unknown as express.Request;

      // Direct custom domain Host takes precedence over a conflicting non-custom X-Forwarded-Host
      expect(
        resolveTrustedRequestOrigin(
          makeReq({
            host: "apexparkourworld.com",
            "x-forwarded-host": "ais-dev-other.us-west2.run.app",
          }),
        ),
      ).toBe("https://apexparkourworld.com");

      // Rejected X-Forwarded-Host behind loopback proxy falls back to canonical domain instead of leaking 127.0.0.1
      expect(
        resolveTrustedRequestOrigin(
          makeReq(
            {
              host: "127.0.0.1:3000",
              "x-forwarded-host": "evil-attacker-123.us-west2.run.app",
            },
            "http",
          ),
        ),
      ).toBe("https://apexparkourworld.com");

      // Legitimate AI Studio preview X-Forwarded-Host resolves cleanly
      expect(
        resolveTrustedRequestOrigin(
          makeReq({
            host: "127.0.0.1:3000",
            "x-forwarded-host": "ais-dev-nssrpedgdqukx2ksqdse52-67113201427.us-west2.run.app",
          }),
        ),
      ).toBe("https://ais-dev-nssrpedgdqukx2ksqdse52-67113201427.us-west2.run.app");
    } finally {
      if (prevAppUrl !== undefined) process.env.APP_URL = prevAppUrl;
      if (prevSiteHost !== undefined) process.env.SITE_HOST = prevSiteHost;
    }
  });

  it("animates CountUp via DOM ref without React re-renders and remembers completed cacheKeys", () => {
    let renderCount = 0;
    const TrackedCountUp: React.FC<{ val: number }> = ({ val }) => {
      renderCount += 1;
      return <CountUp value={val} duration={400} cacheKey="test-kpi" />;
    };

    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    let now = 1_000;
    vi.spyOn(performance, "now").mockImplementation(() => now);

    const container = mountNode(<TrackedCountUp val={100} />);
    expect(renderCount).toBe(1);
    const outer = container.querySelector("span[aria-label='100']");
    expect(outer).not.toBeNull();

    // Advance rAF frames; DOM text updates directly with zero additional React renders
    now = 1_200;
    const cb1 = rafCallbacks.shift();
    expect(cb1).toBeDefined();
    cb1!(now);
    expect(renderCount).toBe(1);

    now = 1_500;
    const cb2 = rafCallbacks.shift();
    if (cb2) cb2(now);
    expect(outer?.textContent).toBe("100");
    expect(renderCount).toBe(1);

    // Remounting with the same cacheKey settles immediately without scheduling another animation
    const queuedBeforeRemount = rafCallbacks.length;
    act(() => {
      mountedRoot!.render(<div key="away" />);
    });
    act(() => {
      mountedRoot!.render(<TrackedCountUp val={100} />);
    });
    expect(rafCallbacks.length).toBe(queuedBeforeRemount);
    expect(container.textContent).toBe("100");
  });

  it("portals ModalChunkErrorBoundary to document.body, separates runtime vs. chunk errors, and isolates InlineChunkErrorBoundary", () => {
    const RuntimeBoom = (): React.ReactElement => {
      throw new TypeError("Cannot read properties of undefined");
    };
    const ChunkBoom = (): React.ReactElement => {
      throw new Error("Failed to fetch dynamically imported module: /assets/SpotPinPicker.js");
    };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const container = mountNode(
        <div>
          <ModalChunkErrorBoundary modalKey="passport" isOpen={true} onDismiss={() => {}}>
            <RuntimeBoom />
          </ModalChunkErrorBoundary>
          <InlineChunkErrorBoundary>
            <ChunkBoom />
          </InlineChunkErrorBoundary>
        </div>,
      );

      // Portaled dialog renders on document.body (outside container) and labels runtime errors accurately
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      const portaledDialog = document.body.querySelector('[role="dialog"]');
      expect(portaledDialog).not.toBeNull();
      expect(portaledDialog?.textContent).toContain("Panel Error");
      expect(portaledDialog?.textContent).not.toContain("Connection Interrupted");

      // InlineChunkErrorBoundary stays inside container without crashing sibling DOM
      const inlineStatus = container.querySelector('[role="status"]');
      expect(inlineStatus?.textContent).toContain("Map picker");
    } finally {
      errSpy.mockRestore();
    }
  });

  it("indexes @instagram + hometown in searchKey and promotes spaceless Live Feed names from Rankings sheets", () => {
    const state = computeAPWState({
      speedCoursesCsv:
        'Course,City,Country,Coordinates,Lead Setter\nCivic Sprint,Denver,United States,"39.7392, -104.9903",RyanFord',
      speedRankingsMCsv:
        'Name,Flag,Country,Instagram,Hometown\nRyan Ford,🇺🇸,United States,@ryanfordpk,"Boulder, CO"',
      speedRankingsFCsv: "",
      speedLiveFeedCsv:
        "Date,Name,Course,City,Country,Video\n2026-05-01,RyanFord,Civic Sprint,Denver,United States,https://youtu.be/abc12345678",
      skillCoursesCsv: "",
      skillRankingsMCsv: "",
      skillRankingsFCsv: "",
      skillLiveFeedCsv: "",
      freeLiveFeedCsv: "",
      coachesCsv: "Name,L1,Strength,Speed,L2\nRyanFord,100%,100%,0%,0%",
      memberTabs: [],
    });

    const ryan = state.allAthletes.find((a) => a.slug === "ryan-ford");
    expect(ryan).toBeDefined();
    expect(ryan?.name).toBe("Ryan Ford");
    expect(ryan?.searchKey).toContain("@ryanfordpk");
    expect(ryan?.searchKey).toContain("ryanfordpk");
    expect(ryan?.searchKey).toContain("boulder");
    expect(ryan?.setterSearchKey).toContain("@ryanfordpk");
    expect(ryan?.coachSearchKey).toContain("@ryanfordpk");
  });
});
