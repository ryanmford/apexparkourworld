import crypto from "crypto";

/**
 * Extracts SHA-256 base64 hashes (`'sha256-...'`) for all executable inline `<script>` blocks
 * in an HTML document, ignoring external `src=` scripts and `application/ld+json` structured data.
 */
export function extractInlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  const seen = new Set<string>();
  const scriptRegex =
    /<script(?![^>]*\bsrc=)(?![^>]*\btype=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const content = match[1];
    if (content && content.trim().length > 0) {
      const digest = crypto.createHash("sha256").update(content, "utf-8").digest("base64");
      const token = `'sha256-${digest}'`;
      if (!seen.has(token)) {
        seen.add(token);
        hashes.push(token);
      }
    }
  }
  return hashes;
}

/**
 * Strictly validates an optional external API origin (`VITE_API_ORIGIN`) for CSP `connect-src`.
 * Rejects paths, query strings, wildcards, credentials, and non-HTTP(S) protocols.
 */
export function normalizeCspConnectOrigin(rawOrigin?: string): string | null {
  const trimmed = (rawOrigin || "").trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
    if (parsed.search || parsed.hash) return null;
    if (!parsed.origin || parsed.origin === "null") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLocalOrPreviewHostHeader(
  rawHeader?: string | string[] | null,
): boolean {
  const firstVal = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const candidate = String(firstVal || "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (!candidate) return false;
  const hostname = candidate.replace(/:\d+$/, "");
  if (!hostname) return false;
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]"
  ) {
    return true;
  }
  const previewSuffixes = [
    ".run.app",
    ".aistudio.google.com",
    ".googleusercontent.com",
  ];
  return previewSuffixes.some(
    (suffix) => hostname.length > suffix.length && hostname.endsWith(suffix),
  );
}

interface FrameAncestorsHostOptions {
  host?: string | string[] | null;
  forwardedHost?: string | string[] | null;
}

function isHostOptionsObj(val: unknown): val is FrameAncestorsHostOptions {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Determines whether `frame-ancestors 'self'` should be enforced in HTTP `Content-Security-Policy`
 * response headers for a given request `Host` and `X-Forwarded-Host`.
 * Custom production domains (`apexparkourworld.com`) enforce clickjacking protection, while
 * loopback (`localhost`, `127.0.0.1`, `[::1]`), Cloud Run (`.run.app`), and AI Studio preview hosts
 * omit it so preview iframes remain embeddable.
 * Requires every present host header (`host` and `forwardedHost`) to be a local/preview host so a
 * forged `X-Forwarded-Host: fake.run.app` cannot strip `frame-ancestors` on custom domains, and
 * defaults closed (`true`) when both headers are empty/absent.
 */
export function shouldIncludeFrameAncestorsForHost(
  hostOrOpts?: string | string[] | null | FrameAncestorsHostOptions,
  forwardedHostArg?: string | string[] | null,
): boolean {
  const hostVal: string | string[] | null | undefined = isHostOptionsObj(hostOrOpts)
    ? hostOrOpts.host
    : hostOrOpts;
  const forwardedVal: string | string[] | null | undefined = isHostOptionsObj(hostOrOpts)
    ? hostOrOpts.forwardedHost
    : forwardedHostArg;
  const hasHost = Boolean(
    Array.isArray(hostVal) ? hostVal[0]?.trim() : String(hostVal || "").trim(),
  );
  const hasForwarded = Boolean(
    Array.isArray(forwardedVal) ? forwardedVal[0]?.trim() : String(forwardedVal || "").trim(),
  );
  if (!hasHost && !hasForwarded) return true;
  if (hasHost && !isLocalOrPreviewHostHeader(hostVal)) return true;
  if (hasForwarded && !isLocalOrPreviewHostHeader(forwardedVal)) return true;
  return false;
}

export function buildCspPolicy(options: {
  isProd: boolean;
  inlineScriptHashes?: string[];
  includeFrameAncestors?: boolean;
  extraConnectOrigin?: string;
}): string {
  const {
    isProd,
    inlineScriptHashes = [],
    includeFrameAncestors = false,
    extraConnectOrigin = process.env.VITE_API_ORIGIN,
  } = options;
  const scriptSrc =
    isProd && inlineScriptHashes.length > 0
      ? `script-src 'self' ${inlineScriptHashes.join(" ")}`
      : "script-src 'self' 'unsafe-inline'";

  const connectSources = [
    "'self'",
    "https://docs.google.com",
    "https://*.googleusercontent.com",
    "https://*.tiles.mapbox.com",
    "https://api.mapbox.com",
    "https://events.mapbox.com",
  ];
  const normalizedExtraOrigin = normalizeCspConnectOrigin(extraConnectOrigin);
  if (normalizedExtraOrigin && !connectSources.includes(normalizedExtraOrigin)) {
    connectSources.push(normalizedExtraOrigin);
  }

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https:",
    `connect-src ${connectSources.join(" ")}`,
    "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://drive.google.com https://docs.google.com https://accounts.google.com https://player.vimeo.com https://www.tiktok.com https://www.loom.com https://streamable.com",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isProd && includeFrameAncestors ? ["frame-ancestors 'self'"] : []),
  ].join("; ");
}

/**
 * Computes inline script SHA-256 hashes for a static HTML page and injects a strict
 * `<meta http-equiv="Content-Security-Policy">` tag (omitting HTTP-header-only `frame-ancestors`).
 */
export function injectStaticCspMeta(html: string): string {
  const cleaned = html.replace(
    /\s*<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>/gi,
    "",
  );
  const hashes = extractInlineScriptHashes(cleaned);
  const policy = buildCspPolicy({
    isProd: true,
    inlineScriptHashes: hashes,
    includeFrameAncestors: false,
  });
  const escapedPolicy = policy.replace(/"/g, "&quot;");
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${escapedPolicy}" />`;

  if (/<meta\s+charset=["'][^"']+["']\s*\/?>/i.test(cleaned)) {
    return cleaned.replace(
      /(<meta\s+charset=["'][^"']+["']\s*\/?>)/i,
      `$1\n    ${metaTag}`,
    );
  }
  return cleaned.replace(/<head>/i, `<head>\n    ${metaTag}`);
}

/**
 * Recomputes the MD5 revision hash of post-prerender `dist/index.html` and updates Workbox's
 * precache manifest entry in `dist/sw.js` (`{url:"index.html",revision:"<md5>"}`) so service
 * workers never serve a stale precache revision mismatch after `scripts/prerender.ts` mutates `index.html`.
 */
export function rewriteWorkboxIndexRevision(
  swSource: string,
  indexHtmlContent: string | Buffer,
): { updated: string; revision: string; replaced: boolean } {
  const revision = crypto.createHash("md5").update(indexHtmlContent).digest("hex");
  const entryRegex =
    /(\{\s*(?:url|["']url["'])\s*:\s*["']\/?index\.html["']\s*,\s*(?:revision|["']revision["'])\s*:\s*["'])[a-f0-9]{16,64}(["']\s*\})/i;
  if (!entryRegex.test(swSource)) {
    return { updated: swSource, revision, replaced: false };
  }
  const updated = swSource.replace(entryRegex, `$1${revision}$2`);
  return { updated, revision, replaced: true };
}
