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

export function buildCspPolicy(options: {
  isProd: boolean;
  inlineScriptHashes?: string[];
  includeFrameAncestors?: boolean;
}): string {
  const { isProd, inlineScriptHashes = [], includeFrameAncestors = false } = options;
  const scriptSrc =
    isProd && inlineScriptHashes.length > 0
      ? `script-src 'self' ${inlineScriptHashes.join(" ")}`
      : "script-src 'self' 'unsafe-inline'";

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https:",
    "connect-src 'self' https://docs.google.com https://*.googleusercontent.com https://*.tiles.mapbox.com https://api.mapbox.com https://events.mapbox.com",
    "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://www.instagram.com https://drive.google.com https://player.vimeo.com https://www.tiktok.com",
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
