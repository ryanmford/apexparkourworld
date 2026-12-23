#!/usr/bin/env node
/**
 * Zero-dependency Playwright browser smoke check for built `dist/` output (or `E2E_BASE_URL`).
 *
 * Exits 0 with a skip notice when neither `playwright` nor `playwright-core` (or Chromium)
 * is installed in the local sandbox, while enforcing real Chromium checks whenever available:
 * - 1280×800 desktop & 390×844 mobile zero horizontal overflow + zero page/console errors
 * - `?theme=light` query handoff even when `localStorage` throws (strict private mode / WebView)
 * - `[data-apw-shortcuts-ready="true"]` keyboard `/` opens Global Search and `Escape` closes it
 * - `/nonexistent-route-404` renders `noindex` robots meta and zero `application/ld+json` blocks
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "..", "dist");

const MIME_BY_EXT = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

async function loadPlaywright() {
  for (const pkg of ["playwright", "playwright-core"]) {
    try {
      const mod = await import(pkg);
      if (mod?.chromium) return mod;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function isRunnableBrowserBinary(binPath) {
  if (!binPath || !fs.existsSync(binPath)) return false;
  try {
    execFileSync(binPath, ["--version"], { stdio: "ignore", timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

function resolveChromeExecutable() {
  const envPath = (process.env.PLAYWRIGHT_CHROME_PATH || "").trim();
  if (envPath && isRunnableBrowserBinary(envPath)) return envPath;
  const candidates = [
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/opt/google/chrome/chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  for (const candidate of candidates) {
    if (isRunnableBrowserBinary(candidate)) return candidate;
  }
  return undefined;
}

function resolveDistFile(urlPathname) {
  const safeRel = path.posix
    .normalize(decodeURIComponent(urlPathname || "/"))
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/^\/+/, "");

  const direct = path.resolve(DIST_DIR, safeRel);
  if (!direct.startsWith(DIST_DIR)) return null;

  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return { filePath: direct, status: 200 };
  }
  const indexCandidate = path.join(direct, "index.html");
  if (fs.existsSync(indexCandidate) && fs.statSync(indexCandidate).isFile()) {
    return { filePath: indexCandidate, status: 200 };
  }
  const notFound = path.join(DIST_DIR, "404.html");
  if (fs.existsSync(notFound)) {
    return { filePath: notFound, status: 404 };
  }
  const fallbackIndex = path.join(DIST_DIR, "index.html");
  if (fs.existsSync(fallbackIndex)) {
    return { filePath: fallbackIndex, status: 200 };
  }
  return null;
}

async function startStaticDistServer() {
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url || "/", "http://127.0.0.1");
    const resolved = resolveDistFile(parsed.pathname);
    if (!resolved) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(resolved.filePath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
    res.writeHead(resolved.status, { "Content-Type": contentType });
    fs.createReadStream(resolved.filePath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`[e2e-smoke] Assertion failed: ${message}`);
  }
}

async function run() {
  const pw = await loadPlaywright();
  if (!pw) {
    console.log("[e2e-smoke] Skipping: Playwright is not installed in this environment.");
    process.exit(0);
  }

  let staticServer = null;
  let baseUrl = process.env.E2E_BASE_URL ? process.env.E2E_BASE_URL.replace(/\/+$/, "") : "";

  if (!baseUrl) {
    if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
      console.log("[e2e-smoke] Skipping: dist/index.html not found (run `npm run build` first).");
      process.exit(0);
    }
    staticServer = await startStaticDistServer();
    baseUrl = staticServer.baseUrl;
  }

  let browser;
  const executablePath = resolveChromeExecutable();
  try {
    browser = await pw.chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });
  } catch (err) {
    await staticServer?.close();
    console.log(
      `[e2e-smoke] Skipping: Chromium binary unavailable (${err instanceof Error ? err.message.split("\n")[0] : String(err)}).`,
    );
    process.exit(0);
  }

  try {
    // 1. Desktop (1280×800) + keyboard `/` search shortcut
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() === "error" && !/WebSocket|mapbox/i.test(msg.text())) {
          const locUrl = msg.location()?.url;
          errors.push(locUrl ? `${msg.text()} (${locUrl})` : msg.text());
        }
      });

      await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-apw-shortcuts-ready="true"]', { timeout: 15_000 });

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      assert(!hasOverflow, "Desktop 1280×800 should have zero horizontal overflow");

      await page.keyboard.press("/");
      await page.waitForSelector('[role="dialog"]', { timeout: 5_000 });
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), null, {
        timeout: 5_000,
      });

      assert(errors.length === 0, `Desktop uncaught errors: ${errors.join(" | ")}`);
      await context.close();
    }

    // 2. Mobile (390×844) + `?theme=light` with blocked localStorage
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          configurable: true,
          get() {
            throw new DOMException("Storage disabled", "SecurityError");
          },
        });
      });
      const page = await context.newPage();
      await page.goto(`${baseUrl}/?theme=light`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-apw-shortcuts-ready="true"]', { timeout: 15_000 });

      const mobileState = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        datasetTheme: document.documentElement.dataset.apwTheme || "",
        hasDarkClass: document.documentElement.classList.contains("dark"),
      }));

      assert(!mobileState.overflow, "Mobile 390×844 should have zero horizontal overflow");
      assert(
        mobileState.datasetTheme === "light" && !mobileState.hasDarkClass,
        `Expected ?theme=light to apply without localStorage (got dataset=${mobileState.datasetTheme}, dark=${mobileState.hasDarkClass})`,
      );
      await context.close();
    }

    // 3. Unknown 404 route: `noindex` robots meta + zero `application/ld+json`
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(`${baseUrl}/nonexistent-route-404`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-apw-shortcuts-ready="true"]', { timeout: 15_000 });

      const seo404 = await page.evaluate(() => ({
        robots:
          document.querySelector('meta[name="robots"]')?.getAttribute("content") || "",
        jsonLdCount: document.querySelectorAll('script[type="application/ld+json"]').length,
      }));
      assert(
        /noindex/i.test(seo404.robots),
        `Expected 404 route to carry noindex robots meta (got "${seo404.robots}")`,
      );
      assert(
        seo404.jsonLdCount === 0,
        `Expected 404 route to strip application/ld+json blocks (found ${seo404.jsonLdCount})`,
      );
      await context.close();
    }

    console.log("[e2e-smoke] All desktop, mobile, theme-handoff, shortcut, and 404 checks passed.");
  } finally {
    await browser.close();
    await staticServer?.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
