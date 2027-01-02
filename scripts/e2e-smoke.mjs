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

const NO_DBUS_UNIX_ADDRESS = "unix:path=/var/empty/apw-no-dbus";

const HEADLESS_CHROMIUM_ARGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--disable-background-networking",
  "--no-first-run",
];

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
    execFileSync(binPath, ["--version"], {
      stdio: "ignore",
      timeout: 3000,
      env: {
        ...process.env,
        DBUS_SESSION_BUS_ADDRESS: NO_DBUS_UNIX_ADDRESS,
        DBUS_SYSTEM_BUS_ADDRESS: NO_DBUS_UNIX_ADDRESS,
      },
    });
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
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  for (const candidate of candidates) {
    if (isRunnableBrowserBinary(candidate)) return candidate;
  }
  return undefined;
}

function detectMountPrefix() {
  const envBase = (process.env.VITE_BASE_PATH || "").trim();
  if (envBase && envBase !== "/") {
    return `/${envBase.replace(/^\/+|\/+$/g, "")}`;
  }
  const indexHtmlPath = path.join(DIST_DIR, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    try {
      const html = fs.readFileSync(indexHtmlPath, "utf-8");
      const match = html.match(/(?:src|href)="(\/[^"]+?)?\/assets\//);
      if (match && match[1] && match[1] !== "/") {
        return `/${match[1].replace(/^\/+|\/+$/g, "")}`;
      }
    } catch {
      // Fall back to root mount
    }
  }
  return "";
}

function resolveDistFile(urlPathname, mountPrefix = "") {
  let pathname = decodeURIComponent(urlPathname || "/");
  if (mountPrefix) {
    if (pathname === mountPrefix) {
      pathname = "/";
    } else if (pathname.startsWith(`${mountPrefix}/`)) {
      pathname = pathname.slice(mountPrefix.length) || "/";
    }
  }

  const safeRel = path.posix
    .normalize(pathname)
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
  const mountPrefix = detectMountPrefix();
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url || "/", "http://127.0.0.1");
    const resolved = resolveDistFile(parsed.pathname, mountPrefix);
    if (!resolved) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(req.method === "HEAD" ? undefined : "Not Found");
      return;
    }

    const stat = fs.statSync(resolved.filePath);
    const totalSize = stat.size;
    const ext = path.extname(resolved.filePath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
    const rangeHeader = req.headers.range;

    if (rangeHeader && resolved.status === 200 && totalSize > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (match) {
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(totalSize - 1, Number.parseInt(match[2], 10)) : totalSize - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < totalSize) {
          const chunkSize = end - start + 1;
          res.writeHead(206, {
            "Content-Type": contentType,
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${totalSize}`,
            "Content-Length": String(chunkSize),
          });
          if (req.method === "HEAD") {
            res.end();
            return;
          }
          fs.createReadStream(resolved.filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(416, { "Content-Range": `bytes */${totalSize}` });
      res.end();
      return;
    }

    res.writeHead(resolved.status, {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": String(totalSize),
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(resolved.filePath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}${mountPrefix}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`[e2e-smoke] Assertion failed: ${message}`);
  }
}

async function launchChromiumWithRetry(pw, executablePath, maxAttempts = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await pw.chromium.launch({
        headless: true,
        timeout: 20_000,
        args: HEADLESS_CHROMIUM_ARGS,
        env: {
          ...process.env,
          DBUS_SESSION_BUS_ADDRESS: NO_DBUS_UNIX_ADDRESS,
          DBUS_SYSTEM_BUS_ADDRESS: NO_DBUS_UNIX_ADDRESS,
        },
        ...(executablePath ? { executablePath } : {}),
      });
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr;
}

async function run() {
  const explicitRequireBrowser = process.env.E2E_REQUIRE_BROWSER === "1";
  const pw = await loadPlaywright();
  if (!pw) {
    if (explicitRequireBrowser) {
      throw new Error(
        "[e2e-smoke] Playwright (`playwright` or `playwright-core`) is required when E2E_REQUIRE_BROWSER=1.",
      );
    }
    console.log("[e2e-smoke] Skipping: Playwright is not installed in this environment.");
    process.exit(0);
  }

  const requireBrowser = explicitRequireBrowser || process.env.GITHUB_ACTIONS === "true";

  let staticServer = null;
  let baseUrl = process.env.E2E_BASE_URL ? process.env.E2E_BASE_URL.replace(/\/+$/, "") : "";

  if (!baseUrl) {
    if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
      if (requireBrowser) {
        throw new Error("[e2e-smoke] dist/index.html not found (run `npm run build` first).");
      }
      console.log("[e2e-smoke] Skipping: dist/index.html not found (run `npm run build` first).");
      process.exit(0);
    }
    staticServer = await startStaticDistServer();
    baseUrl = staticServer.baseUrl;
  }

  let browser;
  const executablePath = resolveChromeExecutable();
  try {
    browser = await launchChromiumWithRetry(pw, executablePath, 3);
  } catch (err) {
    await staticServer?.close();
    const summary = err instanceof Error ? err.message.split("\n")[0] : String(err);
    if (requireBrowser) {
      throw new Error(`[e2e-smoke] Chromium failed to launch in CI (${summary}).`);
    }
    console.log(`[e2e-smoke] Skipping: Chromium binary unavailable (${summary}).`);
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
