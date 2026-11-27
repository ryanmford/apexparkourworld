import type { Athlete } from "../types.ts";
import { formatCoachCredentials, getAthleteTotalClips } from "./apw-utils.ts";

export interface PageMeta {
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  canonicalUrl?: string;
  jsonLd?: Record<string, unknown>;
}

export function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function describeAthlete(athlete: Athlete): string {
  const parts: string[] = [];
  const totalClips = getAthleteTotalClips(athlete);
  if (athlete.totalRuns > 0) {
    const stylePart = athlete.styleLevel > 0 ? ` · Style LVL ${athlete.styleLevel}` : "";
    parts.push(
      `Speed LVL ${athlete.speedLevel} · Skill LVL ${athlete.skillLevel}${stylePart} · ${totalClips} total ${totalClips === 1 ? "clip" : "clips"}`,
    );
  } else if (totalClips > 0) {
    parts.push(`${totalClips} total ${totalClips === 1 ? "clip" : "clips"}`);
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

export function buildAthleteJsonLd(
  athlete: Athlete,
  canonicalUrl: string,
  imageUrl: string,
  section: "player" | "coach" = "player",
): Record<string, unknown> {
  const roles: string[] = [];
  if (athlete.totalRuns > 0) roles.push("Parkour Athlete");
  if (athlete.coaching) roles.push("Parkour Coach");
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: athlete.name,
    url: canonicalUrl,
    image: imageUrl,
    description: describeAthlete(athlete),
    jobTitle: roles.join(" & ") || (section === "coach" ? "Parkour Coach" : "Parkour Athlete"),
    memberOf: {
      "@type": "SportsOrganization",
      name: "APEX PARKOUR WORLD",
    },
    ...(athlete.countries.length > 0 ? { nationality: athlete.countries[0] } : {}),
  };
}

export function injectMetaTags(template: string, meta: PageMeta): string {
  const safeTitle = escapeHtml(meta.title);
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
    .replace(/<meta property="og:title"[^>]*>/i, () => `<meta property="og:title" content="${safeTitle}" />`)
    .replace(
      /<meta property="og:description"[^>]*>/i,
      () => `<meta property="og:description" content="${safeDesc}" />`,
    )
    .replace(/<meta property="og:image"[^>]*>/i, () => `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta property="og:image:alt"[^>]*>/i, () => `<meta property="og:image:alt" content="${safeAlt}" />`)
    .replace(
      /<meta name="twitter:title"[^>]*>/i,
      () => `<meta name="twitter:title" content="${safeTitle}" />`,
    )
    .replace(
      /<meta name="twitter:description"[^>]*>/i,
      () => `<meta name="twitter:description" content="${safeDesc}" />`,
    )
    .replace(/<meta name="twitter:image"[^>]*>/i, () => `<meta name="twitter:image" content="${safeImage}" />`)
    .replace(/<meta name="twitter:image:alt"[^>]*>/i, () => `<meta name="twitter:image:alt" content="${safeAlt}" />`);

  if (meta.jsonLd) {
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

  return html;
}
