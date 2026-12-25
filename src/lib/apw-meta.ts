import type { Athlete, ComputedAPWState, KpiStats, SpotRecord } from "../types.ts";
import {
  createFoldedSlug,
  formatCoachCredentials,
  formatSetterSummary,
  getAthleteTotalClips,
  normalizeForSearch,
  resolveCountryFromFlag,
} from "./apw-utils.ts";

export const OG_IMAGE_CACHE_BUST = "v3";

export interface PageMeta {
  title: string;
  ogTitle?: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  canonicalUrl?: string;
  jsonLd?: Record<string, unknown>;
  stripJsonLd?: boolean;
  extraHeadTags?: string[];
}

/**
 * Safely decodes a single URL path segment without throwing URIError on malformed percent-encoding.
 */
export function safeDecodeRouteSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return null;
  }
}

/**
 * Resolves a spot from a canonical spotId (`spot-...`), unprefixed id, spot slug,
 * or diacritic/special-Latin folded fallback (e.g. `evry-1`, `malmo-park`).
 */
export function resolveSpotLookup(
  rawSpot: string,
  spots: SpotRecord[],
  bySpotId?: Map<string, SpotRecord>,
): SpotRecord | null {
  const trimmed = (rawSpot || "").trim();
  if (!trimmed || trimmed.length > 200) return null;
  const key = trimmed.toLowerCase();
  if (/^[a-z0-9-]{1,200}$/.test(key)) {
    if (bySpotId) {
      const direct = bySpotId.get(key) || bySpotId.get(`spot-${key}`);
      if (direct) return direct;
    }
    const exact = spots.find(
      (s) => s.id === key || s.id === `spot-${key}` || s.slug.toLowerCase() === key,
    );
    if (exact) return exact;
  }

  const folded = createFoldedSlug(trimmed);
  if (!folded) return null;
  const unprefixed = folded.replace(/^spot-/, "");
  return (
    spots.find((s) => {
      const sSlugFolded = createFoldedSlug(s.slug);
      const sNameFolded = createFoldedSlug(s.name);
      return (
        s.id === folded ||
        s.id === `spot-${unprefixed}` ||
        sSlugFolded === folded ||
        sSlugFolded === unprefixed ||
        sNameFolded === folded ||
        sNameFolded === unprefixed
      );
    }) || null
  );
}

/**
 * Resolves an athlete by exact slug first, then falls back to diacritic/special-Latin
 * folded slug matching (e.g. `soren-hansen` or `søren-hansen` -> `Søren Hansen`)
 * and spaceless normalized matching (e.g. `ryanford` -> `Ryan Ford`).
 */
export function resolveAthleteLookup(
  rawSlug: string,
  athletes: Athlete[],
  bySlug?: Map<string, Athlete> | Record<string, Athlete>,
): Athlete | null {
  const trimmed = (rawSlug || "").trim();
  if (!trimmed || trimmed.length > 160) return null;
  const key = trimmed.toLowerCase();
  if (bySlug) {
    const direct = bySlug instanceof Map ? bySlug.get(key) : bySlug[key];
    if (direct) return direct;
  }
  const exact = athletes.find((a) => a.slug.toLowerCase() === key);
  if (exact) return exact;

  const folded = createFoldedSlug(trimmed);
  if (folded) {
    if (bySlug && folded !== key) {
      const directFolded = bySlug instanceof Map ? bySlug.get(folded) : bySlug[folded];
      if (directFolded) return directFolded;
    }
    const foldedMatch = athletes.find(
      (a) => a.slug.toLowerCase() === folded || createFoldedSlug(a.name) === folded,
    );
    if (foldedMatch) return foldedMatch;
  }

  const norm = normalizeForSearch(trimmed);
  if (!norm) return null;
  const compact = norm.replace(/\s+/g, "");
  return (
    athletes.find((a) => {
      const nameNorm = normalizeForSearch(a.name);
      return (
        nameNorm === norm ||
        (Boolean(compact) && nameNorm.replace(/\s+/g, "") === compact) ||
        a.searchKey === norm
      );
    }) || null
  );
}

function hasControlCharOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) {
      return true;
    }
  }
  return false;
}

function isSafeDynamicRouteSegment(rawSegment: string, maxLength = 200): boolean {
  if (!rawSegment || rawSegment.length > maxLength) return false;
  if (hasControlCharOrBackslash(rawSegment)) return false;
  const decoded = safeDecodeRouteSegment(rawSegment);
  if (!decoded || decoded.length > maxLength) return false;
  if (decoded === "." || decoded === "..") return false;
  if (decoded.includes("/") || hasControlCharOrBackslash(decoded)) return false;
  if (/(?:^|\/)\.\.?(?:\/|$)/.test(decoded)) return false;
  return true;
}

export function isKnownAppRoute(pathname: string): boolean {
  if (!pathname || pathname.length > 512 || hasControlCharOrBackslash(pathname)) {
    return false;
  }
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (
    clean === "/" ||
    clean === "/home" ||
    clean === "/submit" ||
    clean === "/stats" ||
    clean === "/map" ||
    clean === "/players" ||
    clean === "/setters" ||
    clean === "/coaches" ||
    clean === "/hof"
  ) {
    return true;
  }
  const mapMatch = clean.match(/^\/map\/([^/?#]+)$/i);
  if (mapMatch) return isSafeDynamicRouteSegment(mapMatch[1], 200);
  const profileMatch = clean.match(/^\/(?:players|setters|coaches)\/([^/?#]+)$/i);
  if (profileMatch) return isSafeDynamicRouteSegment(profileMatch[1], 160);
  return false;
}

export function getStaticRouteTitle(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/" || clean === "/home") return "APEX PARKOUR WORLD";
  if (clean === "/submit") return "Verify Your Progress | APEX PARKOUR WORLD";
  if (clean === "/map") return "Global Spot Map | APEX PARKOUR WORLD";
  if (clean === "/players" || clean === "/stats") return "Players Leaderboard | APEX PARKOUR WORLD";
  if (clean === "/setters") return "Setters Leaderboard | APEX PARKOUR WORLD";
  if (clean === "/coaches") return "Coaches Leaderboard | APEX PARKOUR WORLD";
  if (clean === "/hof") return "Hall of Fame | APEX PARKOUR WORLD";
  return "Page Not Found | APEX PARKOUR WORLD";
}

export function getStaticRouteOgTitle(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/" || clean === "/home") return "APEX PARKOUR WORLD";
  if (clean === "/submit") return "Verify Your Progress";
  if (clean === "/map") return "Global Spot Map";
  if (clean === "/players" || clean === "/stats") return "Players Leaderboard";
  if (clean === "/setters") return "Setters Leaderboard";
  if (clean === "/coaches") return "Coaches Leaderboard";
  if (clean === "/hof") return "Hall of Fame";
  return "Page Not Found";
}

export function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function describeSpot(spot: SpotRecord): string {
  const trackLabel = spot.track === "speed" ? "Speed Course" : "Skill Challenge";
  const loc = [spot.city, spot.state, spot.country].filter(Boolean).join(", ");
  const details: string[] = [];
  if (spot.lengthMeters) details.push(`${spot.lengthMeters}m`);
  if (spot.courseType) details.push(spot.courseType);
  const detailStr = details.length > 0 ? ` (${details.join(" · ")})` : "";
  const setterNames =
    spot.leadNames.length > 0
      ? spot.leadNames
      : spot.assistNames.length > 0
        ? spot.assistNames
        : [];
  const assistSuffix =
    spot.leadNames.length > 0 && spot.assistNames.length > 0
      ? ` with ${spot.assistNames.join(", ")}`
      : "";
  const setterStr =
    setterNames.length > 0 ? ` Set by ${setterNames.join(", ")}${assistSuffix}.` : "";
  return `${spot.name} — verified ${trackLabel}${detailStr}${loc ? ` in ${loc}` : ""}.${setterStr}`;
}

export function buildSpotJsonLd(
  spot: SpotRecord,
  canonicalUrl: string,
  imageUrl: string,
): Record<string, unknown> {
  const hasAddress = Boolean(spot.city || spot.state || spot.country);
  const additionalProperty: Array<Record<string, unknown>> = [
    {
      "@type": "PropertyValue",
      name: "Discipline",
      value: spot.track === "speed" ? "Speed Course" : "Skill Challenge",
    },
  ];
  if (
    typeof spot.lengthMeters === "number" &&
    Number.isFinite(spot.lengthMeters) &&
    spot.lengthMeters > 0
  ) {
    additionalProperty.push({
      "@type": "PropertyValue",
      name: "Length",
      value: Math.round(spot.lengthMeters),
      unitCode: "MTR",
    });
  }
  if (spot.courseType && spot.courseType.trim()) {
    additionalProperty.push({
      "@type": "PropertyValue",
      name: "Course Type",
      value: spot.courseType.trim(),
    });
  }
  return {
    "@context": "https://schema.org",
    "@type": "SportsActivityLocation",
    name: spot.name,
    url: canonicalUrl,
    image: imageUrl,
    description: describeSpot(spot),
    geo: {
      "@type": "GeoCoordinates",
      latitude: spot.lat,
      longitude: spot.lng,
    },
    ...(hasAddress
      ? {
          address: {
            "@type": "PostalAddress",
            ...(spot.city ? { addressLocality: spot.city } : {}),
            ...(spot.state ? { addressRegion: spot.state } : {}),
            ...(spot.country ? { addressCountry: spot.country } : {}),
          },
        }
      : {}),
    additionalProperty,
  };
}

export function describeAthlete(athlete: Athlete): string {
  const parts: string[] = [];
  const totalClips = getAthleteTotalClips(athlete);
  if (athlete.totalRuns > 0) {
    const freePart = athlete.freeLevel > 0 ? ` · Free LVL ${athlete.freeLevel}` : "";
    parts.push(
      `Speed LVL ${athlete.speedLevel} · Skill LVL ${athlete.skillLevel}${freePart} · ${totalClips} total ${totalClips === 1 ? "clip" : "clips"}`,
    );
  } else if (totalClips > 0) {
    parts.push(`${totalClips} total ${totalClips === 1 ? "clip" : "clips"}`);
  }
  if (athlete.setterStats && athlete.setterStats.totalSets > 0) {
    parts.push(formatSetterSummary(athlete.setterStats));
  }
  if (athlete.coaching) {
    parts.push(formatCoachCredentials(athlete.coaching, { includeInProgress: true }));
  }
  if (athlete.foundations?.earned) {
    parts.push(
      `Foundations ${athlete.foundations.completedCount}/${athlete.foundations.totalCount} Earned`,
    );
  }
  return (
    parts.join(" · ") ||
    `${athlete.name}'s verified public progression record on APEX PARKOUR WORLD.`
  );
}

export function resolveCanonicalAppLogoUrl(canonicalUrl?: string): string {
  if (canonicalUrl) {
    try {
      const parsed = new URL(canonicalUrl);
      const isGhPagesSubpath =
        parsed.pathname === "/apexparkourworld" ||
        parsed.pathname.startsWith("/apexparkourworld/");
      return `${parsed.origin}${isGhPagesSubpath ? "/apexparkourworld" : ""}/pwa-512x512.png`;
    } catch {
      // Fall back to root-relative icon path when canonicalUrl is relative
    }
  }
  return "/pwa-512x512.png";
}

export function buildAthleteJsonLd(
  athlete: Athlete,
  canonicalUrl: string,
  imageUrl: string,
  section: "player" | "setter" | "coach" = "player",
): Record<string, unknown> {
  const roles: string[] = [];
  if (athlete.totalRuns > 0) roles.push("Parkour Athlete");
  if (athlete.setterStats && athlete.setterStats.totalSets > 0) roles.push("Parkour Course Setter");
  if (athlete.coaching) roles.push("Parkour Coach");
  const fallbackRole =
    section === "coach"
      ? "Parkour Coach"
      : section === "setter"
        ? "Parkour Course Setter"
        : "Parkour Athlete";
  const verifiedNationality =
    athlete.homeCountry || (athlete.flag ? resolveCountryFromFlag(athlete.flag) : "");
  const orgLogoUrl = resolveCanonicalAppLogoUrl(canonicalUrl);
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: athlete.name,
    url: canonicalUrl,
    image: imageUrl,
    description: describeAthlete(athlete),
    jobTitle: roles.join(" & ") || fallbackRole,
    memberOf: {
      "@type": "SportsOrganization",
      name: "APEX PARKOUR WORLD",
      logo: orgLogoUrl,
    },
    ...(verifiedNationality ? { nationality: verifiedNationality } : {}),
  };
}

export function injectMetaTags(template: string, meta: PageMeta): string {
  const safeTitle = escapeHtml(meta.title);
  const safeOgTitle = escapeHtml(meta.ogTitle || meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeAlt = escapeHtml(meta.imageAlt);
  const safeUrl = meta.canonicalUrl ? escapeHtml(meta.canonicalUrl) : "";

  let html = template
    .replace(/<title>.*?<\/title>/s, () => `<title>${safeTitle}</title>`)
    .replace(/<meta name="title"[^>]*>/i, () => `<meta name="title" content="${safeTitle}" />`)
    .replace(/<meta name="description"[^>]*>/i, () => `<meta name="description" content="${safeDesc}" />`)
    .replace(/<link rel="canonical"[^>]*>/i, () =>
      safeUrl ? `<link rel="canonical" href="${safeUrl}" />` : "",
    )
    .replace(/<meta property="og:url"[^>]*>/i, () =>
      safeUrl ? `<meta property="og:url" content="${safeUrl}" />` : "",
    )
    .replace(/<meta name="twitter:url"[^>]*>/i, () =>
      safeUrl ? `<meta name="twitter:url" content="${safeUrl}" />` : "",
    )
    .replace(/<meta property="og:title"[^>]*>/i, () => `<meta property="og:title" content="${safeOgTitle}" />`)
    .replace(
      /<meta property="og:description"[^>]*>/i,
      () => `<meta property="og:description" content="${safeDesc}" />`,
    )
    .replace(/<meta property="og:image"[^>]*>/i, () => `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta property="og:image:alt"[^>]*>/i, () => `<meta property="og:image:alt" content="${safeAlt}" />`)
    .replace(
      /<meta name="twitter:title"[^>]*>/i,
      () => `<meta name="twitter:title" content="${safeOgTitle}" />`,
    )
    .replace(
      /<meta name="twitter:description"[^>]*>/i,
      () => `<meta name="twitter:description" content="${safeDesc}" />`,
    )
    .replace(/<meta name="twitter:image"[^>]*>/i, () => `<meta name="twitter:image" content="${safeImage}" />`)
    .replace(/<meta name="twitter:image:alt"[^>]*>/i, () => `<meta name="twitter:image:alt" content="${safeAlt}" />`);

  if (meta.stripJsonLd) {
    html = html.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, "");
  } else if (meta.jsonLd) {
    const safeJson = JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c");
    const scriptTag = `<script type="application/ld+json">${safeJson}</script>`;
    if (/<script type="application\/ld\+json">[\s\S]*?<\/script>/i.test(html)) {
      html = html.replace(
        /<script type="application\/ld\+json">[\s\S]*?<\/script>/i,
        () => scriptTag,
      );
    } else {
      html = html.replace("</head>", () => `    ${scriptTag}\n  </head>`);
    }
  }

  if (Array.isArray(meta.extraHeadTags) && meta.extraHeadTags.length > 0) {
    const uniqueTags = Array.from(
      new Set(meta.extraHeadTags.map((t) => t.trim()).filter(Boolean)),
    ).filter((tag) => !html.includes(tag));
    if (uniqueTags.length > 0) {
      const block = uniqueTags.map((t) => `    ${t}`).join("\n");
      html = html.replace("</head>", () => `${block}\n  </head>`);
    }
  }

  return html;
}

export function buildDefaultWebApplicationJsonLd(
  canonicalUrl?: string,
  kpiStats?: Partial<KpiStats> | null,
): Record<string, unknown> {
  const hasLiveKpis = Boolean(kpiStats && (kpiStats.totalPlayers || 0) > 0);
  const spotsCount = kpiStats?.mappedSpots ?? kpiStats?.totalSpots ?? 0;
  const clipsCount = kpiStats?.totalClips ?? kpiStats?.totalRuns ?? 0;
  const description = hasLiveKpis
    ? `Track level-up progressions across Speed, Skill, and Free, Foundations video proofs, and Coaching Certifications across ${(kpiStats!.totalPlayers || 0).toLocaleString("en-US")} players, ${(kpiStats!.totalCountries || 0).toLocaleString("en-US")} countries, ${spotsCount.toLocaleString("en-US")} spots, and ${clipsCount.toLocaleString("en-US")} verified clips on the public record.`
    : "Track level-up progressions across Speed, Skill, and Free, Foundations video proofs, and Coaching Certifications on the public record.";
  const logoUrl = resolveCanonicalAppLogoUrl(canonicalUrl);
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "APEX PARKOUR WORLD",
    ...(canonicalUrl ? { url: canonicalUrl } : {}),
    image: logoUrl,
    applicationCategory: "SportsApplication",
    operatingSystem: "All",
    description,
    publisher: {
      "@type": "SportsOrganization",
      name: "APEX PARKOUR WORLD",
      logo: logoUrl,
    },
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  };
}

/**
 * Synchronizes `<script type="application/ld+json">` inside `document.head` during SPA transitions.
 * Skips DOM writes when the serialized JSON payload already matches the server/prerendered tag,
 * preserves rich prerendered athlete JSON-LD until full profile details hydrate, and removes
 * structured data cleanly on client-side 404 views (`jsonLd === null`).
 */
export function syncClientJsonLd(
  doc: Document,
  jsonLd: Record<string, unknown> | null,
  options?: { preservePrerendered?: boolean },
): void {
  const existing = doc.head?.querySelector<HTMLScriptElement>(
    'script[type="application/ld+json"]',
  );
  if (!jsonLd) {
    existing?.remove();
    return;
  }
  if (
    options?.preservePrerendered &&
    existing &&
    existing.getAttribute?.("data-apw-jsonld-client") !== "true" &&
    existing.dataset?.apwJsonldClient !== "true" &&
    (existing.textContent || "").trim().length > 0
  ) {
    return;
  }
  const serialized = JSON.stringify(jsonLd).replace(/</g, "\\u003c");
  if (existing) {
    const currentTrimmed = (existing.textContent || "").trim();
    if (currentTrimmed === serialized) return;
    try {
      if (JSON.stringify(JSON.parse(currentTrimmed)).replace(/</g, "\\u003c") === serialized) {
        return;
      }
    } catch {
      // Overwrite malformed existing JSON-LD block
    }
    existing.textContent = serialized;
    existing.setAttribute?.("data-apw-jsonld-client", "true");
    if (existing.dataset) existing.dataset.apwJsonldClient = "true";
    return;
  }
  if (!doc.head) return;
  const script = doc.createElement("script");
  script.type = "application/ld+json";
  script.setAttribute?.("data-apw-jsonld-client", "true");
  if (script.dataset) script.dataset.apwJsonldClient = "true";
  script.textContent = serialized;
  doc.head.appendChild(script);
}

/**
 * Derives an accurate `<lastmod>` UTC date (`YYYY-MM-DD`) from the latest verified run or spot
 * date in the live snapshot, clamping out future date typos and falling back to `generatedAt`.
 */
export function deriveSnapshotLastmod(
  data?: Pick<ComputedAPWState, "allAthletes" | "spots" | "generatedAt"> | null,
): string {
  const maxAllowedDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  let latest = "";
  const consider = (raw?: string | null) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return;
    if (trimmed > maxAllowedDate) return;
    if (trimmed > latest) latest = trimmed;
  };

  if (data) {
    for (const athlete of data.allAthletes) {
      consider(athlete.latestActivityDate);
    }
    for (const spot of data.spots) {
      consider(spot.dateSet);
    }
    if (!latest && typeof data.generatedAt === "number" && data.generatedAt > 0) {
      return new Date(data.generatedAt).toISOString().slice(0, 10);
    }
  }

  return latest || new Date().toISOString().slice(0, 10);
}

export function buildSitemapXml(urls: string[], lastmod?: string): string {
  const isoDate = lastmod || new Date().toISOString().slice(0, 10);
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const entries = uniqueUrls
    .map(
      (loc) =>
        `  <url>\n    <loc>${escapeHtml(loc)}</loc>\n    <lastmod>${escapeHtml(isoDate)}</lastmod>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function buildRobotsTxt(siteBaseUrl: string): string {
  const cleanBase = siteBaseUrl.replace(/\/+$/, "");
  return `User-agent: *\nAllow: /\n\nSitemap: ${cleanBase}/sitemap.xml\n`;
}
